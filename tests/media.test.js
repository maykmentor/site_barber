// C2 e C6: envio de imagens pelo painel e entrega das imagens salvas no banco.
const assert = require('node:assert/strict');
const { after, before, beforeEach, test } = require('node:test');

const { callApi, interceptFetch, loginAsAdmin } = require('./support/api-client');
const { createJpegBuffer, createPngBuffer, createPngOfSize, createWebpBuffer, dataUrl } = require('./support/helpers');
const { startLocalServer } = require('./support/local-server');

const MAX_BYTES = 1500 * 1024;
const IMMUTABLE = 'public, max-age=31536000, s-maxage=31536000, immutable';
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

const upload = (body, options = { token }) => callApi(server, '/api/upload-image', { method: 'POST', body, ...options });
const config = () => server.store.rows.get('barber_config');
const download = async url => {
    const response = await fetch(url.startsWith('/') ? `${server.url}${url}` : url);
    return { response, bytes: Buffer.from(await response.arrayBuffer()) };
};

test('upload-image aceita JPEG, PNG e WebP e devolve URL pública que abre', async () => {
    const images = [
        ['image/jpeg', 'jpg', createJpegBuffer()],
        ['image/png', 'png', createPngBuffer()],
        ['image/webp', 'webp', createWebpBuffer()]
    ];

    for (const [mime, extension, buffer] of images) {
        const result = await upload({ image: dataUrl(mime, buffer) });

        assert.equal(result.status, 200, result.text);
        assert.equal(result.data.success, true);
        assert.match(result.data.url, new RegExp(
            `/storage/v1/object/public/site-media/barber_config-[a-f0-9]{8}/[a-f0-9]{32}\\.${extension}$`
        ));
        const { response, bytes } = await download(result.data.url);
        assert.equal(response.headers.get('content-type'), mime);
        assert.deepEqual(bytes, buffer);
    }

    const bucket = server.store.buckets.get('site-media');
    assert.equal(bucket.public, true);
    assert.deepEqual(bucket.allowed_mime_types, ['image/jpeg', 'image/png', 'image/webp']);
});

test('imagem enviada ao Storage é servida com cache de um ano', async () => {
    const result = await upload({ image: dataUrl('image/webp', createWebpBuffer()) });

    const { response } = await download(result.data.url);

    assert.equal(response.headers.get('cache-control'), 'max-age=31536000');
});

test('upload-image recusa assinatura falsa, tipo trocado e formato não aceito', async () => {
    const invalid = [
        { image: dataUrl('image/png', Buffer.from('<svg xmlns="http://www.w3.org/2000/svg"></svg>')) },
        { image: dataUrl('image/jpeg', createPngBuffer()) },
        { image: dataUrl('image/gif', Buffer.from('GIF89a-ficticio')) },
        { image: 'data:image/png;base64,***' },
        { image: 42 },
        {}
    ];

    for (const body of invalid) {
        const result = await upload(body);
        assert.equal(result.status, 400, JSON.stringify(body).slice(0, 60));
        assert.equal(result.data.success, false);
    }
    assert.equal((await upload('{invalido', { token, headers: { 'content-type': 'application/json' } })).status, 400);
    assert.equal(server.store.objects.size, 0);
});

test('upload-image aceita até 1,5 MB', async () => {
    const image = size => dataUrl('image/png', createPngOfSize(size));

    const atLimit = await upload({ image: image(MAX_BYTES) });
    const overLimit = await upload({ image: image(MAX_BYTES + 1) });

    assert.equal(atLimit.status, 200, atLimit.text);
    assert.equal(overLimit.status, 413);
});

test('upload-image exige sessão e não vaza erro do Storage', async () => {
    const image = dataUrl('image/png', createPngBuffer());
    assert.equal((await upload({ image }, {})).status, 401);
    assert.equal((await upload({ image }, { token: 'abc.def' })).status, 401);
    assert.equal(server.store.buckets.size, 0);

    const restore = interceptFetch(url => (url.includes('/storage/v1/')
        ? new Response('{"message":"detalhe-interno"}', { status: 500 })
        : null));
    try {
        const result = await upload({ image });
        assert.equal(result.status, 502);
        assert.doesNotMatch(result.text, /detalhe-interno/);
    } finally {
        restore();
    }
});

test('get-config aponta imagens embutidas para /api/media, que entrega com cache imutável', async () => {
    const published = await callApi(server, '/api/get-config');
    assert.equal(published.headers.get('cache-control'), 'public, max-age=0, s-maxage=60');

    const logo = published.data.config.general.logo_url;
    const mobile = published.data.config.gallery.find(item => item.id === 'cortes-1').img_mobile;
    assert.match(logo, /^\/api\/media\?ref=general\.logo_url&v=[a-f0-9]{16}$/);
    assert.match(mobile, /^\/api\/media\?ref=gallery\.cortes-1\.img_mobile&v=[a-f0-9]{16}$/);

    for (const [url, original] of [[logo, config().general.logo_url], [mobile, config().gallery[1].img_mobile]]) {
        const { response, bytes } = await download(url);
        assert.equal(response.status, 200);
        assert.equal(response.headers.get('content-type'), 'image/png');
        assert.equal(response.headers.get('cache-control'), IMMUTABLE);
        assert.equal(response.headers.get('x-content-type-options'), 'nosniff');
        assert.equal(dataUrl('image/png', bytes), original);
    }
});

test('versão divergente tem cache curto; o que não existe dá 404 com o mesmo cache curto', async () => {
    const stale = await download('/api/media?ref=general.logo_url&v=0000000000000000');
    assert.equal(stale.response.status, 200);
    assert.equal(stale.response.headers.get('cache-control'), 'public, max-age=0, s-maxage=60');

    for (const route of [
        '/api/media?ref=general.logo_url_mobile&v=1',
        '/api/media?ref=gallery.cortes-0.img&v=1',
        '/api/media?ref=integrations.places_key&v=1',
        '/api/media?v=1',
        '/api/media'
    ]) {
        const { response } = await download(route);
        assert.equal(response.status, 404, route);
        assert.equal(response.headers.get('cache-control'), 'public, max-age=0, s-maxage=60', route);
    }
    assert.equal((await callApi(server, '/api/media?ref=general.logo_url', { method: 'POST', body: {} })).status, 405);
});

test('media só entrega arquivo com assinatura de imagem aceita', async () => {
    config().general.logo_url = dataUrl('image/png', Buffer.from('<script>alert(1)</script>'));
    config().general.logo_url_mobile = 'data:image/svg+xml;base64,PHN2Zz4=';

    for (const ref of ['general.logo_url', 'general.logo_url_mobile']) {
        const { response } = await download(`/api/media?ref=${ref}&v=1`);
        assert.equal(response.status, 404, ref);
    }
});
