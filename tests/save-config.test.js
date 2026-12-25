// C5: salvar pelo painel sem perder segredos, imagens ou campos que não vieram.
const assert = require('node:assert/strict');
const { after, afterEach, before, beforeEach, test } = require('node:test');

const { renderCustomScripts } = require('../api/_lib/custom-scripts');
const { callApi, interceptFetch, loginAsAdmin } = require('./support/api-client');
const { LEGACY_WEBHOOK_URL, startLocalServer } = require('./support/local-server');

const PUBLIC_URL = /\/storage\/v1\/object\/public\/site-media\/barber_config-[a-f0-9]{8}\/[a-f0-9]{32}\.png$/;
let server;
let token;
let restoreFetch = null;

before(async () => {
    server = await startLocalServer();
    token = await loginAsAdmin(server);
});

beforeEach(() => server.reset());

afterEach(() => {
    restoreFetch?.();
    restoreFetch = null;
});

after(async () => {
    await server.close();
});

const stored = () => server.store.rows.get('barber_config');
const adminData = async () => (await callApi(server, '/api/admin-config', { token })).data;
const adminConfig = async () => (await adminData()).config;
// Como o painel: envia a versão que acabou de carregar.
const save = async config => callApi(server, '/api/save-config', {
    method: 'POST',
    body: { config, base_version: (await adminData()).version },
    token
});

test('salvar só uma seção preserva chave, scripts e o restante', async () => {
    const before = structuredClone(stored());
    delete before.integrations.webhook_url;

    const result = await save({ general: { ...before.general, name: 'Nome novo' } });

    assert.equal(result.status, 200, result.text);
    assert.equal(result.data.success, true);
    assert.equal(typeof result.data.message, 'string');
    assert.equal(result.data.has_places_key, true);
    assert.doesNotMatch(result.text, /chave-ficticia-local|"places_key"/);
    assert.equal(result.data.config.general.name, 'Nome novo');
    assert.equal(stored().general.name, 'Nome novo');
    assert.deepEqual(stored().integrations, before.integrations);
    assert.deepEqual(stored().custom_scripts, before.custom_scripts);
    assert.deepEqual(stored().services, before.services);
});

test('o envio do painel, sem places_key, mantém a chave', async () => {
    const config = await adminConfig();
    config.integrations.gtm_id = 'GTM-NOVO00';
    await save(config);
    assert.equal(stored().integrations.places_key, 'chave-ficticia-local');
    assert.equal(stored().integrations.gtm_id, 'GTM-NOVO00');

    await save({ integrations: { places_key: '' } });
    assert.equal(stored().integrations.places_key, 'chave-ficticia-local');
    assert.equal(stored().integrations.places_id, 'PLACE_ID_FICTICIO');
});

test('places_key_clear apaga a chave e uma chave nova substitui', async () => {
    const cleared = await save({ integrations: { places_key_clear: true } });
    assert.equal(cleared.data.has_places_key, false);
    assert.equal(Object.hasOwn(stored().integrations, 'places_key'), false);
    assert.equal(Object.hasOwn(stored().integrations, 'places_key_clear'), false);
    assert.equal(stored().integrations.places_id, 'PLACE_ID_FICTICIO');

    const replaced = await save({ integrations: { places_key: 'nova-chave-ficticia' } });
    assert.equal(stored().integrations.places_key, 'nova-chave-ficticia');
    assert.equal(replaced.data.has_places_key, true);
    assert.doesNotMatch(replaced.text, /nova-chave-ficticia/);
});

test('o código do script é gravado e devolvido byte a byte', async () => {
    const code = '<script>\r\n\tvar i = "data:image/png;base64,AAAA"; // $& /api/media?ref=hero.bg_image\r\n</script>  ';

    const result = await save({ custom_scripts: [{ id: 'a', name: 'Pixel', code, enabled: true }] });

    assert.equal(result.status, 200, result.text);
    assert.equal(stored().custom_scripts[0].code, code);
    assert.equal(result.data.config.custom_scripts[0].code, code);
    assert.equal(renderCustomScripts(stored()), code);
});

test('o webhook é descartado, tanto o enviado quanto o que estava salvo', async () => {
    assert.equal(stored().integrations.webhook_url, LEGACY_WEBHOOK_URL);

    const untouched = await save({ general: { ...stored().general } });
    assert.equal(Object.hasOwn(stored().integrations, 'webhook_url'), false);
    assert.doesNotMatch(untouched.text, /webhook/);

    for (const webhook of ['https://novo.invalid/webhook', '']) {
        const result = await save({ integrations: { webhook_url: webhook } });
        assert.equal(result.status, 200, result.text);
        assert.equal(Object.hasOwn(stored().integrations, 'webhook_url'), false);
        assert.doesNotMatch(result.text, /webhook/);
    }
    assert.equal(stored().integrations.places_key, 'chave-ficticia-local');
});

test('nenhuma rota devolve o webhook que ainda está no banco', async () => {
    stored().custom_scripts = [];
    const pages = ['/', '/privacidade', '/admin', '/robots.txt', '/sitemap.xml'];
    const apis = ['/api/get-config', '/api/admin-config', '/api/places', '/api/media?ref=integrations.webhook_url&v=1'];

    // O painel cita o nome do campo no próprio código (para apagá-lo): nas páginas vale o valor.
    for (const route of pages) {
        assert.doesNotMatch((await callApi(server, route)).text, /webhook-antigo/, route);
    }
    for (const route of apis) {
        assert.doesNotMatch((await callApi(server, route, { token })).text, /webhook/, route);
    }
    assert.equal(stored().integrations.webhook_url, LEGACY_WEBHOOK_URL);
    assert.deepEqual(server.store.blockedRequests, []);
});

test('imagens embutidas vão para o bucket site-media e viram URL', async () => {
    const result = await save(await adminConfig());

    assert.equal(result.status, 200, result.text);
    const gallery = Object.fromEntries(stored().gallery.map(item => [item.id, item]));
    assert.match(stored().general.logo_url, PUBLIC_URL);
    assert.match(gallery['cortes-1'].img, PUBLIC_URL);
    assert.match(gallery['cortes-1'].img_mobile, PUBLIC_URL);
    assert.equal(gallery['equipe-0'].img, gallery['cortes-1'].img);
    assert.equal(gallery['cortes-0'].img, 'assets/images/corte1.webp');
    assert.equal(server.store.objects.size, 3);
    assert.equal(server.store.buckets.get('site-media').public, true);
    assert.equal(result.data.config.general.logo_url, stored().general.logo_url);
});

test('se o envio da imagem falhar, mantém a original sem mostrar o erro interno', async () => {
    const original = stored().general.logo_url;
    restoreFetch = interceptFetch(url => (url.includes('/storage/v1/object/site-media/')
        ? new Response('{"message":"detalhe-interno"}', { status: 500 })
        : null));

    const result = await save(await adminConfig());

    assert.equal(result.status, 200, result.text);
    assert.equal(stored().general.logo_url, original);
    assert.doesNotMatch(result.text, /detalhe-interno/);
});

test('erro do banco não chega ao painel com detalhes', async () => {
    restoreFetch = interceptFetch((url, init) => (url.includes('/rest/v1/configuracoes') && init.method === 'PATCH'
        ? new Response('{"message":"detalhe-interno"}', { status: 400 })
        : null));

    const result = await save({ general: { name: 'x' } });

    assert.equal(result.status, 500);
    assert.equal(result.data.success, false);
    assert.doesNotMatch(result.text, /detalhe-interno|Supabase respondeu|400/);
});

test('script inválido é recusado com o nome do item e nada é gravado', async () => {
    const before = structuredClone(stored());

    const result = await save({ custom_scripts: [{ id: 'a', name: 'Pixel quebrado', code: '<script>fbq()', enabled: true }] });

    assert.equal(result.status, 400);
    assert.match(result.data.error, /Pixel quebrado/);
    assert.ok(result.data.errors.length >= 1);
    assert.deepEqual(stored(), before);
    assert.equal((await save({ custom_scripts: [{ name: 'Fecha a página', code: '</body>', enabled: true }] })).status, 400);
    assert.deepEqual(stored(), before);
});

test('script com $& é gravado sem alteração', async () => {
    const code = '<script>var marcador = "$& $1 $$";</script>';

    const result = await save({ custom_scripts: [{ id: 'a', name: 'Marcador', code, enabled: true }] });

    assert.equal(result.status, 200, result.text);
    assert.equal(stored().custom_scripts[0].code, code);
    assert.equal(stored().custom_scripts.length, 1);
});

test('URL /api/media que voltar no envio vira a imagem salva, nunca um link para si mesma', async () => {
    const published = (await callApi(server, '/api/get-config')).data.config;

    const result = await save({ general: published.general });

    assert.equal(result.status, 200, result.text);
    assert.match(stored().general.logo_url, PUBLIC_URL);

    const before = structuredClone(stored());
    const invalid = await save({ general: { logo_url: '/api/media?ref=gallery.sumiu.img&v=1' } });
    assert.equal(invalid.status, 400);
    assert.deepEqual(stored(), before);
});

test('galeria nova enviada aposenta as listas do formato antigo', async () => {
    stored().gallery_interno = ['assets/images/interno1.webp'];
    stored().gallery_externo = 'assets/images/externo.webp';

    await save({ gallery: [] });

    assert.deepEqual(stored().gallery, []);
    assert.equal(Object.hasOwn(stored(), 'gallery_interno'), false);
    assert.equal(Object.hasOwn(stored(), 'gallery_externo'), false);
});

test('salvar exige sessão e um objeto de configuração', async () => {
    const before = structuredClone(stored());

    const anonymous = await callApi(server, '/api/save-config', { method: 'POST', body: { config: {} } });

    assert.equal(anonymous.status, 401);
    for (const config of [undefined, null, 'texto', [1]]) {
        assert.equal((await save(config)).status, 400, String(config));
    }
    assert.deepEqual(stored(), before);
});
