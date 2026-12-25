// Leitura da configuração: uma chamada, só a coluna dados e sempre com tempo limite.
const assert = require('node:assert/strict');
const { after, afterEach, before, beforeEach, test } = require('node:test');

const { loadRemoteConfig, resetSharedConfig } = require('../api/_lib/supabase-config');
const { callApi, interceptFetch, loginAsAdmin } = require('./support/api-client');
const { startLocalServer } = require('./support/local-server');

const CONFIG_ENDPOINT = '/rest/v1/configuracoes';
const PUBLIC_LIMIT_MS = 5000;
const realTimeout = AbortSignal.timeout;
let server;
let token;
let restoreFetch = null;
let requestedLimits = [];

before(async () => {
    server = await startLocalServer();
    token = await loginAsAdmin(server);
});

beforeEach(() => {
    server.reset();
    requestedLimits = [];
    // Encurta os limites para o teste não esperar segundos, guardando o que o código pediu.
    AbortSignal.timeout = ms => {
        requestedLimits.push(ms);
        return realTimeout.call(AbortSignal, 50);
    };
});

afterEach(() => {
    AbortSignal.timeout = realTimeout;
    restoreFetch?.();
    restoreFetch = null;
});

after(async () => {
    await server.close();
});

// Banco que não responde: só termina antes se o código abortar. Sem aborto, responde
// vazio depois de 1 s e o teste falha.
function hang(signal) {
    return new Promise((resolve, reject) => {
        const giveUp = setTimeout(() => resolve(new Response('[]')), 1000);
        signal?.addEventListener('abort', () => {
            clearTimeout(giveUp);
            reject(signal.reason);
        });
    });
}

const freezeDatabase = () => interceptFetch((url, init) => (url.includes(CONFIG_ENDPOINT) ? hang(init.signal) : null));

test('sem sinal de quem chama, a leitura desiste em 5 s', async () => {
    restoreFetch = freezeDatabase();

    await assert.rejects(loadRemoteConfig(), { name: 'TimeoutError' });
    assert.deepEqual(requestedLimits, [PUBLIC_LIMIT_MS]);
});

test('o sinal de quem chama continua valendo', async () => {
    restoreFetch = freezeDatabase();
    const controller = new AbortController();

    const pending = loadRemoteConfig(controller.signal);
    controller.abort();

    await assert.rejects(pending, { name: 'AbortError' });
    assert.deepEqual(requestedLimits, []);
});

test('cada leitura pública é uma única chamada que pede só a coluna dados', async () => {
    const reads = [];
    restoreFetch = interceptFetch(url => {
        if (url.includes(CONFIG_ENDPOINT)) reads.push(url);
    });

    for (const route of ['/api/get-config', '/api/media?ref=hero.bg_image', '/api/places']) {
        reads.length = 0;
        resetSharedConfig();
        await callApi(server, route);
        assert.equal(reads.length, 1, route);
        assert.match(reads[0], /[?&]select=dados$/, route);
    }
});

test('com o banco travado, as rotas públicas desistem em até 5 s e não guardam o erro em cache', async () => {
    restoreFetch = freezeDatabase();

    for (const [route, status] of [['/api/get-config', 500], ['/api/media?ref=hero.bg_image', 503], ['/api/places', 502]]) {
        requestedLimits = [];
        const response = await callApi(server, route);
        assert.equal(response.status, status, route);
        assert.equal(response.headers.get('cache-control'), 'no-store', route);
        assert.ok(requestedLimits.length > 0 && Math.max(...requestedLimits) <= PUBLIC_LIMIT_MS, `${route}: ${requestedLimits}`);
    }
});

test('salvar com o banco travado devolve erro sem gravar nada', async () => {
    const saved = structuredClone(server.store.rows.get('barber_config'));
    const { version } = (await callApi(server, '/api/admin-config', { token })).data;
    restoreFetch = freezeDatabase();

    const response = await callApi(server, '/api/save-config', {
        method: 'POST',
        token,
        body: { config: { general: { name: 'Nome novo' } }, base_version: version }
    });

    assert.equal(response.status, 500);
    assert.deepEqual(server.store.rows.get('barber_config'), saved);
});
