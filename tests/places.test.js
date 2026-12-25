// C8: avaliações do Google sem expor a chave.
const assert = require('node:assert/strict');
const { after, before, beforeEach, test } = require('node:test');

const { callApi, loginAsAdmin } = require('./support/api-client');
const { startLocalServer } = require('./support/local-server');

const REVIEW_FIELDS = ['author_name', 'author_url', 'profile_photo_url', 'rating', 'relative_time_description', 'text'];
let server;
let token;

before(async () => {
    server = await startLocalServer();
    token = await loginAsAdmin(server);
});

beforeEach(() => server.reset());

after(async () => {
    await server.close();
});

const stored = () => server.store.rows.get('barber_config');
const lastCall = () => server.store.googleCalls.at(-1).params;
const post = (body, options = { token }) => callApi(server, '/api/places', { method: 'POST', body, ...options });

test('GET público usa a chave e o place_id salvos, repassa só os campos combinados e tem cache de 1 h', async () => {
    const response = await callApi(server, '/api/places');

    assert.equal(response.status, 200);
    assert.equal(response.headers.get('cache-control'), 'public, max-age=0, s-maxage=3600');
    assert.equal(response.data.success, true);
    assert.equal(response.data.rating, 4.8);
    assert.equal(response.data.user_ratings_total, 12);
    assert.equal(response.data.reviews.length, 3);
    for (const review of response.data.reviews) assert.deepEqual(Object.keys(review).sort(), REVIEW_FIELDS);
    assert.doesNotMatch(response.text, /chave-ficticia-local/);
    assert.equal(lastCall().key, 'chave-ficticia-local');
    assert.equal(lastCall().place_id, 'PLACE_ID_FICTICIO');
    assert.equal(lastCall().reviews_sort, 'newest');
    assert.equal(lastCall().language, 'pt-BR');
});

test('a chave do ambiente vem antes da chave do banco', async () => {
    process.env.GOOGLE_PLACES_API_KEY = 'chave-do-ambiente';
    try {
        await callApi(server, '/api/places');
        assert.equal(lastCall().key, 'chave-do-ambiente');
    } finally {
        delete process.env.GOOGLE_PLACES_API_KEY;
    }
});

test('sem place_id ou sem chave responde vazio e não chama o Google', async () => {
    for (const field of ['places_id', 'places_key']) {
        server.reset();
        stored().integrations[field] = '';

        const response = await callApi(server, '/api/places');

        assert.equal(response.status, 200, field);
        assert.equal(response.data.success, false);
        assert.deepEqual(response.data.reviews, []);
        assert.equal(response.headers.get('cache-control'), 'public, max-age=0, s-maxage=60');
        assert.equal(server.store.googleCalls.length, 0);
    }
});

test('erro do Google vira mensagem genérica e não fica em cache', async () => {
    stored().integrations.places_key = 'chave-invalida';

    const response = await callApi(server, '/api/places');

    assert.equal(response.status, 502);
    assert.equal(response.headers.get('cache-control'), 'no-store');
    assert.doesNotMatch(response.text, /API key|chave-invalida|REQUEST_DENIED/i);
});

test('GET com parâmetros é recusado sem chamar o Google', async () => {
    const response = await callApi(server, '/api/places?placeId=OUTRO&x=1');

    assert.equal(response.status, 400);
    assert.equal(server.store.googleCalls.length, 0);
});

test('POST exige sessão antes de chamar o Google', async () => {
    const response = await post({ apiKey: 'chave-qualquer', placeId: 'OUTRO' }, {});

    assert.equal(response.status, 401);
    assert.equal(server.store.googleCalls.length, 0);
});

test('POST do painel usa a chave digitada ou a salva e explica o erro', async () => {
    const saved = await post({ placeId: 'OUTRO' });
    assert.equal(saved.status, 200, saved.text);
    assert.equal(saved.headers.get('cache-control'), 'no-store');
    assert.equal(lastCall().key, 'chave-ficticia-local');
    assert.equal(lastCall().place_id, 'OUTRO');
    assert.deepEqual(Object.keys(saved.data.reviews[0]).sort(), REVIEW_FIELDS);
    assert.doesNotMatch(saved.text, /chave-ficticia-local/);

    await post({ apiKey: 'chave-digitada', placeId: 'OUTRO' });
    assert.equal(lastCall().key, 'chave-digitada');

    const denied = await post({ apiKey: 'chave-invalida', placeId: 'OUTRO' });
    assert.equal(denied.status, 400);
    assert.match(denied.data.error, /negada/i);

    assert.equal((await post({})).status, 400);
    assert.equal((await callApi(server, '/api/places', { method: 'PUT', body: {} })).status, 405);
});

test('limite por IP', async () => {
    let response;
    for (let index = 0; index < 31; index += 1) {
        response = await callApi(server, '/api/places', { headers: { 'x-forwarded-for': '203.0.113.30' } });
    }

    assert.equal(response.status, 429);
    assert.equal(response.headers.get('cache-control'), 'no-store');
    assert.equal(server.store.googleCalls.length, 30);
});
