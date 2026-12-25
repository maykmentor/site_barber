// Rotas e cabeçalhos do vercel.json (C11), verificados pelo servidor local.
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const { after, before, test } = require('node:test');

const { startLocalServer } = require('./support/local-server');

const ROOT = path.resolve(__dirname, '..');
let server;

before(async () => {
    server = await startLocalServer();
});

after(async () => {
    await server.close();
});

const get = (route, options = {}) => fetch(`${server.url}${route}`, { redirect: 'manual', ...options });

test('arquivos internos respondem 404', async () => {
    const hidden = [
        '/lib/admin-auth.js', '/lib/', '/tests/support/local-server.js', '/docs/especificacao-melhorias.md',
        '/scripts/gerar-hash-senha.js', '/DOCUMENTACAO.md', '/supabase_rate_limits.sql',
        '/package.json', '/package-lock.json', '/vercel.json', '/tailwind.config.js', '/.vercelignore',
        '/.gitignore', '/.env.local', '/token.md', '/check_deploy_temp.js', '/node_modules/jpeg-js/package.json',
        '/layout', '/.git/HEAD', '/.maestri/roles',
        '/api/_lib/admin-auth.js', '/api/_lib/admin-auth', '/api/_lib/'
    ];

    for (const route of hidden) {
        const response = await get(route);
        assert.equal(response.status, 404, route);
        assert.equal(response.headers.get('x-content-type-options'), 'nosniff', route);
    }
});

test('páginas públicas saem com cabeçalhos de segurança', async () => {
    const response = await get('/');

    assert.equal(response.status, 200);
    assert.match(response.headers.get('content-type'), /text\/html/);
    assert.equal(response.headers.get('x-content-type-options'), 'nosniff');
    assert.equal(response.headers.get('referrer-policy'), 'strict-origin-when-cross-origin');
    assert.equal(response.headers.get('x-frame-options'), 'SAMEORIGIN');
});

test('painel fica fora dos buscadores e do cache', async () => {
    const admin = await get('/admin');
    const withExtension = await get('/admin.html');

    assert.equal(admin.status, 200);
    assert.match(await admin.text(), /<form/i);
    assert.equal(admin.headers.get('x-robots-tag'), 'noindex, nofollow');
    assert.equal(admin.headers.get('cache-control'), 'no-store');
    assert.equal(withExtension.status, 308);
    assert.equal(withExtension.headers.get('location'), '/admin');
});

test('assets têm cache longo, imutável só quando versionados', async () => {
    const styles = await get('/assets/css/app-compiled.min.css');
    const versioned = await get('/assets/css/app-compiled.min.css?v=1');
    const image = await get('/assets/images/hero-bg.webp');

    assert.equal(styles.status, 200);
    assert.equal(styles.headers.get('cache-control'), 'public, max-age=86400, stale-while-revalidate=604800');
    assert.equal(versioned.headers.get('cache-control'), 'public, max-age=31536000, immutable');
    assert.equal(image.headers.get('cache-control'), 'public, max-age=2592000');
    assert.equal(image.headers.get('content-type'), 'image/webp');
});

test('endereços antigos redirecionam e /privacidade chega à função da página', async () => {
    const index = await get('/index');
    const privacy = await get('/privacidade');

    assert.equal(index.status, 308);
    assert.equal(index.headers.get('location'), '/');
    assert.equal(privacy.status, 200);
    assert.match(privacy.headers.get('content-type'), /text\/html/);
});

test('get-config local nunca devolve segredos', async () => {
    const response = await get('/api/get-config');
    const text = await response.text();

    assert.equal(response.status, 200);
    assert.equal(JSON.parse(text).success, true);
    assert.doesNotMatch(text, /chave-ficticia-local|webhook|places_key|custom_scripts|data:image/);
});

test('o rastreio no servidor e a senha de atendimento não existem mais', async () => {
    for (const route of ['/api/track-whatsapp', '/api/create-attendance-password']) {
        const response = await get(route, { method: 'POST', body: '{}', headers: { 'content-type': 'application/json' } });
        assert.equal(response.status, 404, route);
    }
});

test('a configuração da Vercel continua dentro do limite e sem perder arquivos das funções', () => {
    const vercel = JSON.parse(fs.readFileSync(path.join(ROOT, 'vercel.json'), 'utf8'));
    const ignore = fs.readFileSync(path.join(ROOT, '.vercelignore'), 'utf8').split(/\r?\n/);
    const functions = fs.readdirSync(path.join(ROOT, 'api')).filter(name => name.endsWith('.js'));

    // Plano Hobby: no máximo 12 funções por deploy.
    assert.ok(functions.length <= 12, `funções em api/: ${functions.length}`);
    assert.equal(vercel.functions['api/page.js'].includeFiles, '{index,privacidade}.html');
    for (const needed of ['_lib', 'api/_lib', '/api/_lib', 'api/_lib/', 'api', '/api', 'assets', '/assets', 'index.html',
        'privacidade.html', 'package.json']) {
        assert.equal(ignore.includes(needed), false, `.vercelignore não pode excluir ${needed}`);
    }
});

// O banco fica em São Paulo (sa-east-1): função em outra região paga a travessia a cada leitura.
test('as funções rodam na mesma região do banco', () => {
    const vercel = JSON.parse(fs.readFileSync(path.join(ROOT, 'vercel.json'), 'utf8'));

    assert.deepEqual(vercel.regions, ['gru1']);
    for (const [name, settings] of Object.entries(vercel.functions)) {
        assert.equal(settings.regions, undefined, `${name} não deve ter região própria`);
    }
});

// Item 8 da auditoria: o que fica fora de api/ é publicado como arquivo. Dentro de api/,
// nomes que começam com _ não viram função nem são servidos.
test('o código compartilhado fica em api/_lib e nenhuma URL dele é atendida', () => {
    const vercel = JSON.parse(fs.readFileSync(path.join(ROOT, 'vercel.json'), 'utf8'));
    const modules = fs.readdirSync(path.join(ROOT, 'api', '_lib'));
    const blocked = vercel.routes.filter(route => route.status === 404).map(route => new RegExp(route.src));

    assert.equal(fs.existsSync(path.join(ROOT, 'lib')), false);
    assert.ok(modules.includes('render-page.js'), modules.join());
    for (const name of modules) {
        for (const url of [`/api/_lib/${name}`, `/api/_lib/${name.replace(/\.js$/, '')}`]) {
            assert.ok(blocked.some(pattern => pattern.test(url)), url);
        }
    }
});

// Caminho errado em `content` apaga as classes da página na compilação seguinte.
test('o Tailwind procura as classes em arquivos que existem', () => {
    const { content } = require('../tailwind.config.js');

    assert.ok(content.includes('./api/_lib/render-page.js'), content.join());
    for (const file of content) assert.ok(fs.existsSync(path.join(ROOT, file)), file);
});
