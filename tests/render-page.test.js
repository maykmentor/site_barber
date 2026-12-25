// Página pública e /privacidade: modelo base, velocidade, conteúdo e falhas. Dados fictícios.
const assert = require('node:assert/strict');
const crypto = require('node:crypto');
const fs = require('node:fs');
const path = require('node:path');
const { afterEach, beforeEach, test } = require('node:test');
const vm = require('node:vm');
const zlib = require('node:zlib');

const { DEFAULT_CONFIG, DEMO_REVIEWS } = require('../assets/js/default-config');
const { VERSIONS, renderHomePage, renderPrivacyPage } = require('../api/_lib/render-page');
const { createResponse } = require('./support/helpers');

const ROOT = path.join(__dirname, '..');
const readText = file => fs.readFileSync(path.join(ROOT, file), 'utf8').replace(/\r\n/g, '\n');
const HOME = readText('index.html');
const PRIVACY = readText('privacidade.html');
const COMPILED_CSS = 'assets/css/app-compiled.min.css';

const ORIGINAL_ENV = { ...process.env };
const ORIGINAL_FETCH = global.fetch;
const ORIGINAL_CONSOLE_ERROR = console.error;

beforeEach(() => {
    process.env.SUPABASE_URL = 'https://projeto.supabase.co';
    process.env.SUPABASE_SERVICE_ROLE_KEY = 'chave-ficticia';
    console.error = () => {};
});

afterEach(() => {
    process.env = { ...ORIGINAL_ENV };
    global.fetch = ORIGINAL_FETCH;
    console.error = ORIGINAL_CONSOLE_ERROR;
});

/* ---------- Apoio ---------- */

const photo = (category, index, extra = {}) => ({
    id: `${category}-${index}`, category, img: `https://imagens.example/${category}-${index}.webp`, title: '', desc: '', ...extra
});

function createConfig(overrides = {}) {
    return {
        general: { name: 'Barbearia Fictícia', whatsapp: '+55 00 90000-0000', google_rating: '4.7', google_reviews_count: '120' },
        hero: { title: 'Título fictício', subtitle: 'Subtítulo fictício', bg_image: 'assets/images/hero-bg.webp', bg_opacity: '25' },
        services: [
            { name: 'Corte', desc: 'Descrição do corte', price: '65' },
            { name: 'Barba', desc: '', price: '50' },
            { name: 'Noivo', desc: '', price: '300' }
        ],
        gallery: [
            photo('equipe', 0, { title: 'Ana Souza' }),
            ...Array.from({ length: 5 }, (_unused, index) => photo('cortes', index)),
            ...Array.from({ length: 4 }, (_unused, index) => photo('interno', index))
        ],
        location: {
            title: 'Perto de você',
            city: 'Cidade Exemplo - MT',
            address: 'Av. Central, 100 - Centro, Cidade Exemplo - MT',
            hours: 'Segunda a Sábado: 09h às 20h',
            map_iframe: 'https://www.google.com/maps/embed?pb=ficticio'
        },
        about: { problem_title: 'Problemas', problems: ['Espera'], solution_title: 'Soluções', solutions: ['Hora marcada: sem fila'] },
        integrations: { gtm_id: 'GTM-FICTICIO', places_id: 'lugar-ficticio', places_key: 'CHAVE-SECRETA' },
        custom_scripts: [],
        ...overrides
    };
}

const renderHome = overrides => renderHomePage(HOME, createConfig(overrides));

// Handler novo a cada chamada: a memória dele não passa de um teste para o outro.
function loadHandler() {
    delete require.cache[require.resolve('../api/page')];
    return require('../api/page');
}

function mockDatabase(answer) {
    const calls = [];
    global.fetch = async url => {
        calls.push(String(url));
        const rows = typeof answer.rows === 'function' ? answer.rows() : answer.rows;
        if (rows instanceof Error) throw rows;
        return { ok: true, status: 200, json: async () => rows };
    };
    return calls;
}

async function open(handler, { query = {}, method = 'GET' } = {}) {
    const res = createResponse();
    await handler({ method, query, headers: { host: 'www.example.com', 'x-forwarded-proto': 'https' } }, res);
    return res;
}

const decode = value => value.replace(/&(amp|lt|gt|quot|#39);/g, (_match, name) => ({ amp: '&', lt: '<', gt: '>', quot: '"', '#39': "'" })[name]);
const visibleText = html => decode(html.replace(/<(style|script|template)[\s\S]*?<\/\1>/g, '').replace(/<[^>]+>/g, ''));

// Textos, endereços e imagens do modelo. A mensagem com {nome} também é o padrão do sistema.
function collectTexts(value) {
    if (typeof value === 'string') return (value.includes(' ') || value.length > 9) && !value.includes('{nome}') ? [value] : [];
    return value && typeof value === 'object' ? Object.values(value).flatMap(collectTexts) : [];
}
const TEMPLATE_TEXTS = collectTexts([{ ...DEFAULT_CONFIG, robots: null, gallery: DEFAULT_CONFIG.gallery.map(item => ({ ...item, id: '' })) }, DEMO_REVIEWS]);
const templateTextsIn = html => {
    const page = `${decode(html)}\n${visibleText(html)}`;
    return TEMPLATE_TEXTS.filter(text => page.includes(text));
};

/* ---------- Modelo base ---------- */

test('sem linha no banco ou sem Supabase, a página mostra o modelo completo fora do Google', async () => {
    assert.ok(TEMPLATE_TEXTS.length > 60);
    for (const [name, prepare] of [
        ['sem linha', () => mockDatabase({ rows: [] })],
        ['sem Supabase', () => { delete process.env.SUPABASE_URL; return mockDatabase({ rows: new Error('não devia ler') }); }]
    ]) {
        prepare();
        const handler = loadHandler();
        const res = await open(handler);
        assert.equal(res.statusCode, 200, name);
        assert.equal(res.headers['x-robots-tag'], 'noindex,follow', name);
        assert.match(res.body, /name="robots" content="noindex,follow"/, name);
        assert.equal(res.headers['cache-control'], 'public, max-age=0, s-maxage=15', name);
        assert.deepEqual(TEMPLATE_TEXTS.filter(text => !templateTextsIn(res.body).includes(text)), [], name);
        // Os exemplos já vêm prontos e o navegador não consulta o Google.
        assert.match(res.body, /<section id="reviews"[^>]*(?<! hidden)>/, name);
        assert.doesNotMatch(res.body, /id="reviews-anchor"/, name);
        assert.equal((await open(handler, { query: { view: 'privacidade' } })).statusCode, 200, name);
    }
});

test('o modelo fica fora do Google mesmo que um dia ganhe nome, telefone e domínio com cara de reais', async () => {
    const original = { ...DEFAULT_CONFIG };
    Object.assign(DEFAULT_CONFIG, createConfig({ seo: { canonical_url: 'https://www.example.com/' } }));
    try {
        mockDatabase({ rows: [] });
        assert.equal((await open(loadHandler())).headers['x-robots-tag'], 'noindex,follow');
        // Os mesmos dados, quando salvos no painel, são publicados.
        mockDatabase({ rows: [{ dados: DEFAULT_CONFIG }] });
        assert.match((await open(loadHandler())).headers['x-robots-tag'], /^index,follow/);
    } finally {
        Object.assign(DEFAULT_CONFIG, original);
    }
});

test('robots.txt que bloqueia o site também tira a página do índice', async () => {
    const seo = { canonical_url: 'https://www.example.com/' };
    for (const [txt, expected] of [['User-agent: *\nAllow: /', /^index,follow/], ['User-agent: *\nDisallow: /', /^noindex,follow$/]]) {
        mockDatabase({ rows: [{ dados: createConfig({ seo, robots: { txt } }) }] });
        assert.match((await open(loadHandler())).headers['x-robots-tag'], expected);
    }
});

test('com configuração salva, nada do modelo aparece, nem com todos os campos apagados', async () => {
    const blank = value => {
        if (Array.isArray(value)) return value.map(blank);
        if (value && typeof value === 'object') return Object.fromEntries(Object.entries(value).map(([key, item]) => [key, blank(item)]));
        return '';
    };
    const erased = blank(DEFAULT_CONFIG);
    erased.gallery.forEach((item, index) => { item.category = DEFAULT_CONFIG.gallery[index].category; });
    erased.general = { ...erased.general, name: 'Barbearia Fictícia', whatsapp: '+55 00 90000-0000' };
    erased.services[0].name = 'Corte';
    erased.gallery.at(-1).title = 'Ana Souza';

    const filled = createConfig({ hero: { title: 'Título fictício', bg_image: 'https://imagens.example/topo.webp' } });
    for (const config of [erased, filled, {}]) {
        mockDatabase({ rows: [{ dados: config }] });
        const res = await open(loadHandler());
        assert.equal(res.statusCode, 200);
        assert.deepEqual(templateTextsIn(res.body), []);
    }
});

test('erro ou demora do banco nunca mostra o modelo', async () => {
    const answer = { rows: new DOMException('tempo esgotado', 'TimeoutError') };
    mockDatabase(answer);
    const handler = loadHandler();

    const unavailable = await open(handler);
    assert.equal(unavailable.statusCode, 503);
    assert.equal(unavailable.headers['cache-control'], 'no-store');
    assert.equal(unavailable.headers['retry-after'], '60');
    assert.deepEqual(templateTextsIn(unavailable.body), []);
    assert.doesNotMatch(unavailable.body, /wa\.me/);

    answer.rows = [{ dados: createConfig() }];
    assert.equal((await open(handler)).headers['cache-control'], 'public, max-age=0, s-maxage=60, stale-while-revalidate=604800, stale-if-error=604800');

    answer.rows = new TypeError('banco fora');
    const lastCopy = await open(handler);
    assert.equal(lastCopy.statusCode, 200);
    assert.equal(lastCopy.headers['cache-control'], 'public, max-age=0, s-maxage=15');
    assert.match(lastCopy.body, /Título fictício/);

    // O modelo não vira "última cópia boa".
    answer.rows = [];
    assert.equal((await open(handler)).statusCode, 200);
    answer.rows = new TypeError('banco fora');
    assert.equal((await open(handler)).statusCode, 503);
});

test('a função da Vercel leva todos os arquivos que a página lê', () => {
    // O rastreador da Vercel só encontra caminhos escritos por extenso.
    const source = readText('api/page.js');
    for (const file of ['index.html', 'privacidade.html', COMPILED_CSS]) {
        assert.ok(source.includes(`path.join(process.cwd(), '${file}')`), file);
    }
    assert.ok(source.includes("require('../assets/js/default-config')"));
});

/* ---------- Velocidade ---------- */

test('o GTM sai no <head>, com o ID do servidor, antes do CSS e sem espera', async () => {
    mockDatabase({ rows: [{ dados: createConfig() }] });
    const { body } = await open(loadHandler());
    const snippet = `(function(w,d,s,l,i){w[l]=w[l]||[];w[l].push({'gtm.start':
new Date().getTime(),event:'gtm.js'});var f=d.getElementsByTagName(s)[0],
j=d.createElement(s),dl=l!='dataLayer'?'&l='+l:'';j.async=true;j.src=
'https://www.googletagmanager.com/gtm.js?id='+i+dl;f.parentNode.insertBefore(j,f);
})(window,document,'script','dataLayer','GTM-FICTICIO');`;
    const position = body.indexOf(snippet);
    assert.ok(position > 0, 'trecho oficial intacto');
    assert.equal(body.split('gtm.js?id=').length, 2, 'uma vez só');
    for (const later of ['<title', '<link', '<style>', '<script src=', '</head>']) assert.ok(position < body.indexOf(later), later);

    // Roda o script do HTML: o GTM entra na hora, menos para quem já recusou.
    const code = body.slice(body.lastIndexOf('<script>', position) + '<script>'.length, body.indexOf('</script>', position));
    const run = getItem => {
        const inserted = [];
        const first = { parentNode: { insertBefore: script => inserted.push(script.src) } };
        const window = {};
        vm.runInNewContext(code, {
            window, localStorage: { getItem }, document: { getElementsByTagName: () => [first], createElement: () => ({}) }
        });
        return inserted;
    };
    const loaded = ['https://www.googletagmanager.com/gtm.js?id=GTM-FICTICIO'];
    assert.deepEqual(run(() => null), loaded);
    assert.deepEqual(run(() => 'aceito'), loaded);
    assert.deepEqual(run(() => { throw new Error('armazenamento bloqueado'); }), loaded);
    assert.deepEqual(run(() => 'recusado'), []);

    for (const gtm_id of ['', 'UA-123', "GTM-1');alert(1)//"]) {
        const page = renderHome({ integrations: { gtm_id } });
        assert.doesNotMatch(page, /googletagmanager|alert\(1\)|privacy-notice/, gtm_id);
    }
});

test('scripts personalizados saem idênticos aos salvos, na ordem, logo antes do </body>', async () => {
    const codes = [
        '<script>window.a = "$& $1 $\' <b>";</script>',
        '<!-- chat -->\n<script async src="https://exemplo.invalid/chat.js"></script>\n<noscript><img src="https://exemplo.invalid/p.gif"></noscript>',
        '<script type="module">window.b = 1;</script>'
    ];
    const disabled = '<script>window.desligado = 1;</script>';
    mockDatabase({ rows: [{ dados: createConfig({ custom_scripts: [
        { id: '1', name: 'A', code: codes[0], enabled: true },
        { id: 'x', name: 'X', code: disabled, enabled: false },
        { id: '2', name: 'B', code: codes[1], enabled: true },
        { id: '3', name: 'C', code: codes[2], enabled: true }
    ] }) }] });
    const handler = loadHandler();
    const { body } = await open(handler);

    // O fim de linha do index.html muda no checkout do Windows; o dos códigos salvos, nunca.
    const end = body.lastIndexOf('</body>');
    assert.ok(body.slice(0, end).endsWith(`${codes.join('\n')}\n`));
    assert.match(body.slice(end), /^<\/body>\s*<\/html>\s*$/);
    assert.ok(!body.includes(disabled));
    const privacy = await open(handler, { query: { view: 'privacidade' } });
    codes.forEach(code => assert.ok(!privacy.body.includes(code)));
    assert.match(privacy.body, /códigos instalados pela barbearia/);
});

test('a imagem do topo tem prioridade; as outras esperam, com o tamanho reservado', () => {
    const page = renderHome({ hero: { bg_image: 'assets/images/hero-bg.webp', bg_image_mobile: '/api/media?ref=hero.bg_image_mobile&v=1' } });
    const preloads = page.match(/<link rel="preload" as="image"[^>]*>/g);
    assert.equal(preloads.length, 2);
    assert.match(preloads[0], /href="\/api\/media\?ref=hero\.bg_image_mobile&amp;v=1" media="\(max-width: 767px\)" fetchpriority="high"/);
    assert.match(preloads[1], /imagesrcset="[^"]+640w, [^"]+1024w" imagesizes="100vw" media="\(min-width: 768px\)" fetchpriority="high"/);

    const images = page.match(/<img\b[^>]*\bsrc="[^>]*>/g);
    const [hero, ...others] = images.filter(image => !image.includes('h-9 w-9'));
    assert.match(hero, /id="hero-bg-img" fetchpriority="high"/);
    assert.doesNotMatch(hero, /lazy/);
    assert.equal(others.length, 10);
    others.forEach(image => assert.match(image, /width="\d+" height="\d+".* loading="lazy" decoding="async"/));
    assert.match(page, /<iframe [^>]*loading="lazy"/);
});

test('o HTML traz o CSS embutido e cabe em 40 KB comprimido', async () => {
    const gallery = Array.from({ length: 20 }, (_unused, index) => photo('cortes', index, { title: `Foto fictícia ${index}`, desc: 'Descrição fictícia da foto' }));
    mockDatabase({ rows: [{ dados: createConfig({ gallery }) }] });
    const { body } = await open(loadHandler());
    assert.ok(body.includes(`<style>${fs.readFileSync(path.join(ROOT, COMPILED_CSS), 'utf8').trim()}</style>`));
    assert.doesNotMatch(body, /rel="stylesheet"/);
    assert.ok(zlib.gzipSync(body).length <= 40 * 1024);
});

test('cada ?v= confere com o conteúdo do arquivo (se falhar, a mensagem traz o valor certo)', () => {
    const hash = file => {
        const content = /\.(?:css|js)$/.test(file) ? readText(file) : fs.readFileSync(path.join(ROOT, file));
        return crypto.createHash('sha256').update(content).digest('hex').slice(0, 10);
    };
    const wrong = [];
    const check = (source, file, version) => {
        if (hash(file) !== version) wrong.push(`${source}: ${file}?v= deve ser ${hash(file)}`);
    };
    for (const source of ['index.html', 'privacidade.html', 'admin.html', 'assets/css/styles.css', COMPILED_CSS]) {
        const references = [...readText(source).matchAll(/\b(assets\/[\w./-]+)\?v=([\da-f]*)/g)];
        // Sem ?v= o arquivo não fica guardado por um ano: o painel pode não usar.
        assert.ok(references.length > 0 || source === 'admin.html', source);
        references.forEach(([, file, version]) => check(source, file, version));
    }
    Object.entries(VERSIONS).forEach(([file, version]) => check('api/_lib/render-page.js', `assets/${file}`, version));
    assert.deepEqual(wrong, []);
});

test('o CSS compilado cobre todas as classes da página e da privacidade', () => {
    // Caminho errado aqui faz a próxima compilação perder as classes, sem erro.
    require('../tailwind.config.js').content.forEach(file => assert.ok(fs.existsSync(path.join(ROOT, file)), file));
    const css = readText(COMPILED_CSS);
    const hooks = new Set(['dark', 'site', 'wa-link', 'group', 'dock']);
    const selector = name => `.${name.replace(/,/g, '\\2c ').replace(/[^\w\s\\-]/g, '\\$&')}`;
    const pages = [
        renderHome(),
        renderHomePage(HOME, DEFAULT_CONFIG, { demoReviews: DEMO_REVIEWS }),
        renderPrivacyPage(PRIVACY, createConfig(), { hasCustomScripts: true })
    ];
    const names = new Set(pages.flatMap(page => [...page.matchAll(/ class="([^"]*)"/g)].flatMap(match => decode(match[1]).split(/\s+/))));
    const missing = [...names].filter(name => name && !hooks.has(name) && !css.includes(selector(name)));
    assert.ok(names.size > 150);
    assert.deepEqual(missing, [], 'recompile o CSS (docs/assets.md)');
});

/* ---------- Conteúdo ---------- */

const sectionIds = page => [...page.matchAll(/<section id="([\w-]+)"/g)].map(match => match[1]);
const menuOf = page => [...page.slice(0, page.indexOf('<details')).matchAll(/<a [^>]*href="#(\w+)">([^<]+)<\/a>/g)].map(match => match[2]).filter(label => !label.startsWith('Pular'));

test('conteúdo pronto no HTML, na ordem combinada, com menu e âncoras válidos', () => {
    const page = renderHome();
    assert.deepEqual(sectionIds(page), ['inicio', 'services', 'reviews', 'team-section', 'gallery', 'location', 'about', 'cta']);
    assert.deepEqual(menuOf(page), ['Serviços', 'Galeria', 'Localização', 'Sobre']);
    assert.match(page, /<h1 id="hero-title"[^>]*>Título fictício<\/h1>/);
    assert.match(page, /<h3 id="serv-0-name"[^>]*>Corte<\/h3>/);
    assert.match(visibleText(page), /★ 4,7 no Google · 120 avaliações/);
    assert.match(visibleText(page), /Serviços a partir de R\$ 50 · Segunda a Sábado: 09h às 20h · Cidade Exemplo - MT/);
    assert.match(page, /href="https:\/\/www\.google\.com\/maps\/search\/\?api=1&amp;query=Barbearia%20Fict%C3%ADcia&amp;query_place_id=lugar-ficticio"/);

    const ids = [...page.matchAll(/ id="([^"]+)"/g)].map(match => match[1]);
    assert.deepEqual(ids.filter((id, index) => ids.indexOf(id) !== index), []);
    for (const [, target] of page.matchAll(/href="#([^"]+)"/g)) assert.ok(ids.includes(target), target);
});

test('campo vazio esconde o trecho, a seção e o link do menu', () => {
    const general = createConfig().general;
    const cases = [
        [{ services: [] }, ['#services', 'id="services"', 'a partir de']],
        [{ services: [{ name: '', price: '10' }] }, ['id="services"', 'R$ 10']],
        [{ gallery: [] }, ['#gallery', 'id="gallery"', 'id="team-section"', 'lightbox']],
        [{ location: {} }, ['#location', 'id="location"', 'id="map"']],
        [{ about: { problem_title: 'Sem itens', problems: ['', ' '], solutions: [] } }, ['#about', 'id="about"', 'Sem itens']],
        [{ integrations: {} }, ['id="reviews"', 'reviews-anchor', 'query_place_id', 'privacy-notice']],
        [{ general: { ...general, whatsapp: '' } }, ['wa.me', 'id="cta"', 'sticky-bar', 'O WhatsApp abre']],
        [{ general: { ...general, google_rating: '' } }, ['no Google ·', '★']],
        [{ general: { ...general, google_reviews_count: '0' } }, ['★']]
    ];
    for (const [overrides, absent] of cases) {
        const page = renderHome(overrides);
        const content = page.slice(page.indexOf('<body'));
        absent.forEach(text => assert.ok(!content.includes(text), `${JSON.stringify(overrides)} ainda mostra ${text}`));
        assert.doesNotMatch(content, /undefined|NaN|\[object|null/);
    }
    assert.match(renderHome({ general: {} }), /© \d{4}\. Todos os direitos reservados\./);
});

test('preço e nota aceitam os formatos digitados no painel', () => {
    const priceOf = price => {
        const page = renderHome({ services: [{ name: 'Corte', price }] });
        return [page.match(/id="serv-0-price"[^>]*>([^<]+)</)?.[1], visibleText(page).match(/a partir de (R\$ [\d.,]*\d)/)?.[1]];
    };
    assert.deepEqual(priceOf('65'), ['R$ 65', 'R$ 65']);
    assert.deepEqual(priceOf(65), ['R$ 65', 'R$ 65']);
    assert.deepEqual(priceOf('R$ 65,50'), ['R$ 65,50', 'R$ 65,50']);
    assert.deepEqual(priceOf('1.200'), ['R$ 1.200', 'R$ 1.200']);
    assert.deepEqual(priceOf('Sob consulta'), ['Sob consulta', undefined]);
    assert.deepEqual(priceOf(''), [undefined, undefined]);
    assert.deepEqual(priceOf('0'), [undefined, undefined]);

    const badgeOf = (google_rating, google_reviews_count) => visibleText(renderHome({ general: { google_rating, google_reviews_count } })).match(/★.*/)?.[0];
    assert.equal(badgeOf('4,9', '+500'), '★ 4,9 no Google · 500 avaliações');
    assert.equal(badgeOf(5, 1), '★ 5,0 no Google · 1 avaliação');
    assert.equal(badgeOf('ótima', '500'), undefined);
    assert.equal(badgeOf('49', '500'), undefined);
});

test('barbeiro sem foto mostra as iniciais; sem foto e sem nome, some', () => {
    const page = renderHome({ gallery: [
        photo('equipe', 0, { img: '', title: 'Ana Souza' }),
        photo('equipe', 1, { img: '', title: 'João da Silva Lima' }),
        photo('equipe', 2, { img: '', title: 'Élio' }),
        photo('equipe', 3, { img: '', title: '', desc: 'Sem nome' }),
        photo('equipe', 4, { title: '' })
    ] });
    const cards = page.match(/<li class="flex md:flex-col[\s\S]*?<\/li>/g).map(card => visibleText(card).replace(/\s+/g, ' ').trim());
    assert.deepEqual(cards, ['AS Ana Souza Agendar com Ana', 'JL João da Silva Lima Agendar com João', 'É Élio Agendar com Élio', 'Agendar']);
    assert.doesNotMatch(page, /Sem nome/);
});

test('textos do painel saem escapados e com "$" intacto; endereço malicioso não vira link', () => {
    const text = '<img src=x onerror=alert(1)> $& $\' "aspas" <!-- CONTEUDO -->';
    const page = renderHome({
        hero: { title: text, subtitle: text },
        general: { name: text, whatsapp: '+55 00 90000-0000', logo_url: 'javascript:alert(2)', instagram_url: 'javascript:alert(3)' },
        services: [null, 'texto', { name: text, desc: text, price: text }],
        gallery: [null, photo('cortes', 0, { title: text }), photo('cortes', 1, { img: 'data:text/html,alert(4)' })],
        location: { address: text, directions_url: 'javascript:alert(5)', map_iframe: '<iframe src="https://www.google.com/maps/embed?pb=1&amp;q=2" onload="alert(6)"></iframe>' },
        colors: { primary: 'red;}</style><script>alert(7)</script>', background: '#abc' },
        buttons: [], about: 'texto'
    });
    assert.doesNotMatch(page, /<img src=x|javascript:|data:text|onload=|alert\(7\)/);
    assert.ok(page.includes('&lt;img src=x onerror=alert(1)&gt; $&amp; $&#39; &quot;aspas&quot; &lt;!-- CONTEUDO --&gt;</h1>'));
    assert.match(page, /<iframe [^>]*src="https:\/\/www\.google\.com\/maps\/embed\?pb=1&amp;q=2"/);
    assert.match(page, /--dynamic-background:#aabbcc/);
});

test('textos inventados ou de outra barbearia não aparecem', () => {
    const banned = /Vagas limitadas|Guilherme R\.|Marcelo S\.|Felipe M\.|São Paulo|VIP|5511999999999|O Que Dizem Nossos Membros|Barber\b|Barbershop/;
    for (const page of [HOME, PRIVACY, renderHome(), renderPrivacyPage(PRIVACY, createConfig())]) {
        assert.doesNotMatch(page.replace(/<!--[\s\S]*?-->/g, ''), banned);
    }
});

/* ---------- Cache ---------- */

test('visita de anúncio reaproveita a configuração lida há menos de um minuto', async () => {
    const calls = mockDatabase({ rows: [{ dados: createConfig() }] });
    const handler = loadHandler();
    await open(handler);
    const ad = await open(handler, { query: { gclid: 'abc' } });
    assert.equal(ad.statusCode, 200);
    assert.equal(calls.length, 1);
    // O endereço limpo, que a CDN guarda, sempre lê o banco: a edição do painel aparece logo.
    await open(handler);
    assert.equal(calls.length, 2);
});

test('só GET e HEAD são aceitos, e HEAD vem sem corpo', async () => {
    const calls = mockDatabase({ rows: [{ dados: createConfig() }] });
    const handler = loadHandler();
    const post = await open(handler, { method: 'POST' });
    assert.equal(post.statusCode, 405);
    assert.equal(post.headers.allow, 'GET, HEAD');
    assert.equal(calls.length, 0);
    const head = await open(handler, { method: 'HEAD' });
    assert.equal(head.statusCode, 200);
    assert.equal(head.body, undefined);
});

/* ---------- Privacidade ---------- */

test('/privacidade descreve só o que o site faz com a configuração atual', async () => {
    mockDatabase({ rows: [{ dados: createConfig() }] });
    const handler = loadHandler();
    const { body, headers } = await open(handler, { query: { view: 'privacidade' } });
    assert.equal(headers['x-robots-tag'], 'noindex,follow');
    assert.match(body, /<link rel="canonical" href="https:\/\/www\.example\.com\/privacidade">/);
    assert.match(body, /Google Tag Manager/);
    assert.match(body, /data-privacy="decline"[\s\S]*data-privacy="accept"/);
    assert.match(visibleText(body), /Contato de Barbearia Fictícia: WhatsApp \+55 00 90000-0000 · Av\. Central, 100/);
    assert.doesNotMatch(body, /webhook|n8n|senha|gtm\.js|instalados pela barbearia/i);

    const minimal = renderPrivacyPage(PRIVACY, { general: { name: 'Barbearia Fictícia' } });
    assert.doesNotMatch(minimal, /Tag Manager|data-privacy|WhatsApp|O mapa e as avaliações|Contato de/);

    const home = await open(handler);
    [body, home.body].forEach(page => assert.doesNotMatch(page, /CHAVE-SECRETA/));
    assert.match(home.body, /href="\/privacidade"/);
    assert.doesNotMatch(visibleText(home.body), /Termos/);
});
