const assert = require('node:assert/strict');
const { test } = require('node:test');

const {
    findImageByRef,
    imageHash,
    parseMediaReference,
    toAdminConfig,
    toPublicConfig
} = require('../api/_lib/public-config');
const { createPngBuffer, createJpegBuffer, createWebpBuffer, dataUrl } = require('./support/helpers');

const PNG = dataUrl('image/png', createPngBuffer(4, 4, [1, 2, 3]));
const JPEG = dataUrl('image/jpeg', createJpegBuffer());
const WEBP = dataUrl('image/webp', createWebpBuffer());

function fixture() {
    return {
        general: { name: 'Barbearia Exemplo', logo_url: PNG, logo_url_mobile: JPEG },
        hero: { title: 'T', bg_image: WEBP, bg_image_mobile: 'assets/images/hero-bg.webp' },
        gallery: [
            { id: 'cortes-1', category: 'cortes', img: PNG, img_mobile: JPEG, title: 'A', desc: 'B' },
            { id: 'interno-2', category: 'interno', img: 'https://example.com/a.webp', img_mobile: '' }
        ],
        integrations: {
            gtm_id: 'GTM-TESTE00',
            places_id: 'PLACE_FICTICIO',
            places_key: 'chave-secreta',
            webhook_url: 'https://webhook.invalid/segredo'
        },
        custom_scripts: [{ id: 's1', name: 'x', code: '<script></script>', enabled: true }]
    };
}

function parseMedia(url) {
    const parsed = new URL(url, 'http://local');
    return { path: parsed.pathname, ref: parsed.searchParams.get('ref'), v: parsed.searchParams.get('v') };
}

test('config pública não altera a entrada', () => {
    const input = fixture();
    const before = structuredClone(input);

    const result = toPublicConfig(input);

    assert.deepEqual(input, before);
    assert.notEqual(result.gallery, input.gallery);
});

test('config pública nunca carrega chave do Places, webhook nem scripts', () => {
    const result = toPublicConfig(fixture());
    const serialized = JSON.stringify(result);

    assert.equal(Object.hasOwn(result, 'custom_scripts'), false);
    assert.equal(Object.hasOwn(result.integrations, 'places_key'), false);
    assert.equal(Object.hasOwn(result.integrations, 'webhook_url'), false);
    assert.doesNotMatch(serialized, /chave-secreta|webhook\.invalid/);
    assert.equal(result.integrations.gtm_id, 'GTM-TESTE00');
    assert.equal(result.integrations.places_id, 'PLACE_FICTICIO');
});

test('imagens embutidas viram /api/media com hash do conteúdo', () => {
    const result = toPublicConfig(fixture());

    const logo = parseMedia(result.general.logo_url);
    assert.deepEqual(logo, { path: '/api/media', ref: 'general.logo_url', v: imageHash(PNG) });
    assert.equal(parseMedia(result.general.logo_url_mobile).ref, 'general.logo_url_mobile');
    assert.equal(parseMedia(result.hero.bg_image).ref, 'hero.bg_image');
    assert.equal(parseMedia(result.hero.bg_image).v, imageHash(WEBP));
    assert.equal(result.hero.bg_image_mobile, 'assets/images/hero-bg.webp');
    assert.equal(parseMedia(result.gallery[0].img).ref, 'gallery.cortes-1.img');
    assert.equal(parseMedia(result.gallery[0].img_mobile).ref, 'gallery.cortes-1.img_mobile');
    assert.equal(result.gallery[1].img, 'https://example.com/a.webp');
    assert.equal(result.gallery[1].img_mobile, '');
    assert.doesNotMatch(JSON.stringify(result), /data:image/);
});

test('tipos fora de JPEG, PNG e WebP não são convertidos', () => {
    const svg = 'data:image/svg+xml;base64,PHN2Zy8+';
    const result = toPublicConfig({ general: { logo_url: svg } });

    assert.equal(result.general.logo_url, svg);
});

test('cada referência pública resolve para a imagem original', () => {
    const input = fixture();
    const result = toPublicConfig(input);

    const cases = [
        [result.general.logo_url, PNG],
        [result.general.logo_url_mobile, JPEG],
        [result.hero.bg_image, WEBP],
        [result.gallery[0].img, PNG],
        [result.gallery[0].img_mobile, JPEG]
    ];
    for (const [url, original] of cases) {
        assert.equal(findImageByRef(input, parseMedia(url).ref), original);
    }
    assert.equal(findImageByRef(input, 'gallery.nao-existe.img'), null);
    assert.equal(findImageByRef(input, 'integrations.places_key'), null);
    assert.equal(findImageByRef(input, 'general.name'), null);
    assert.equal(findImageByRef(input, '__proto__.polluted'), null);
});

test('galeria antiga vira lista nova com ids estáveis e campos legados removidos', () => {
    const legacy = {
        gallery: [PNG, '', 'assets/images/corte2.webp'],
        gallery_mobile: ['', '', JPEG],
        gallery_titles: ['Um', '', 'Três'],
        gallery_interno: [WEBP],
        gallery_externo: 'assets/images/externo.webp',
        gallery_clientes: ['assets/images/cliente1.webp']
    };

    const first = toPublicConfig(legacy);
    const second = toPublicConfig(legacy);

    assert.deepEqual(first, second);
    assert.deepEqual(first.gallery.map(item => item.id), [
        'cortes-0', 'cortes-2', 'interno-0', 'externo-0', 'clientes-0'
    ]);
    assert.deepEqual(first.gallery.map(item => item.category), ['cortes', 'cortes', 'interno', 'externo', 'clientes']);
    assert.equal(first.gallery[0].title, 'Um');
    assert.equal(first.gallery[1].title, 'Três');
    // Sem título ou descrição salvos, fica vazio: nenhum texto do modelo entra no site do cliente.
    assert.deepEqual(first.gallery.map(item => item.title), ['Um', 'Três', '', '', '']);
    assert.deepEqual(first.gallery.map(item => item.desc), ['', '', '', '', '']);
    assert.equal(parseMedia(first.gallery[1].img_mobile).ref, 'gallery.cortes-2.img_mobile');
    assert.equal(findImageByRef(legacy, 'gallery.cortes-2.img_mobile'), JPEG);
    assert.equal(findImageByRef(legacy, 'gallery.interno-0.img'), WEBP);
    for (const key of ['gallery_mobile', 'gallery_titles', 'gallery_interno', 'gallery_externo', 'gallery_clientes']) {
        assert.equal(Object.hasOwn(first, key), false, key);
    }
});

test('itens novos sem id ou com id repetido recebem ids únicos e estáveis', () => {
    const input = {
        gallery: [
            { category: 'cortes', img: PNG },
            { id: 'a', category: 'cortes', img: JPEG },
            { id: 'a', category: 'cortes', img: WEBP },
            null
        ]
    };

    const first = toPublicConfig(input);
    const second = toPublicConfig(input);

    assert.deepEqual(first, second);
    const ids = first.gallery.map(item => item.id);
    assert.equal(ids.length, 3);
    assert.equal(new Set(ids).size, 3);
    assert.equal(ids[1], 'a');
    for (const item of first.gallery) {
        assert.equal(findImageByRef(input, parseMedia(item.img).ref).startsWith('data:image/'), true);
    }
});

test('configuração ausente ou inválida devolve null e não cria galeria do nada', () => {
    assert.equal(toPublicConfig(null), null);
    assert.equal(toPublicConfig(undefined), null);
    assert.equal(toPublicConfig('texto'), null);
    assert.equal(Object.hasOwn(toPublicConfig({ general: {} }), 'gallery'), false);
    assert.deepEqual(toPublicConfig({ gallery: [] }).gallery, []);
});

test('config do painel remove só a chave do Places e o webhook que saiu do projeto', () => {
    const input = fixture();
    const result = toAdminConfig(input);

    assert.equal(Object.hasOwn(result.integrations, 'places_key'), false);
    assert.equal(Object.hasOwn(result.integrations, 'webhook_url'), false);
    assert.equal(result.integrations.places_id, input.integrations.places_id);
    assert.equal(input.integrations.webhook_url, 'https://webhook.invalid/segredo');
    assert.equal(result.custom_scripts.length, 1);
    assert.equal(result.general.logo_url, PNG);
    assert.equal(input.integrations.places_key, 'chave-secreta');
    assert.equal(toAdminConfig(null), null);
});

test('referência de mídia só é reconhecida em caminho relativo de /api/media', () => {
    assert.equal(parseMediaReference('/api/media?ref=hero.bg_image&v=abc'), 'hero.bg_image');
    assert.equal(parseMediaReference('api/media?ref=gallery.x%201.img&v=abc'), 'gallery.x 1.img');
    assert.equal(parseMediaReference('https://outro.example.com/api/media?ref=hero.bg_image'), null);
    assert.equal(parseMediaReference('//outro.example.com/api/media?ref=hero.bg_image'), null);
    assert.equal(parseMediaReference('/api/media'), null);
    assert.equal(parseMediaReference(PNG), null);
    assert.equal(parseMediaReference(undefined), null);
});
