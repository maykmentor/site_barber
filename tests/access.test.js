// C4 e C10: painel, sessões, senha e limite de tentativas.
const assert = require('node:assert/strict');
const { spawnSync } = require('child_process');
const { EventEmitter } = require('events');
const path = require('path');
const { after, afterEach, before, beforeEach, test } = require('node:test');

const { createPasswordHash, isValidAdminPassword } = require('../api/_lib/admin-auth');
const { resetRateLimitMemory } = require('../api/_lib/rate-limit');
const { readHidden } = require('../scripts/gerar-hash-senha');
const { callApi, interceptFetch, loginAsAdmin } = require('./support/api-client');
const { startLocalServer } = require('./support/local-server');

const ROOT = path.resolve(__dirname, '..');
let server;
let originalHash;
let restoreFetch = null;

before(async () => {
    server = await startLocalServer();
    originalHash = process.env.ADMIN_PASSWORD_HASH;
});

beforeEach(() => server.reset());

afterEach(() => {
    process.env.ADMIN_PASSWORD_HASH = originalHash;
    restoreFetch?.();
    restoreFetch = null;
});

after(async () => {
    await server.close();
});

const login = (password, ip) => callApi(server, '/api/admin-login', {
    method: 'POST',
    body: { password },
    headers: { 'x-forwarded-for': ip }
});

test('admin-config exige sessão, não usa cache e nunca devolve a chave do Places', async () => {
    const anonymous = await callApi(server, '/api/admin-config');
    const forged = await callApi(server, '/api/admin-config', { token: 'abc.def' });
    const response = await callApi(server, '/api/admin-config', { token: await loginAsAdmin(server) });

    assert.equal(anonymous.status, 401);
    assert.equal(forged.status, 401);
    assert.equal(anonymous.headers.get('cache-control'), 'no-store');
    assert.equal(response.status, 200);
    assert.equal(response.headers.get('cache-control'), 'no-store');
    assert.equal(response.data.success, true);
    assert.equal(response.data.has_places_key, true);
    assert.doesNotMatch(response.text, /chave-ficticia-local|"places_key"|webhook/);
    assert.equal(response.data.config.integrations.places_id, 'PLACE_ID_FICTICIO');
    assert.equal(response.data.config.custom_scripts.length, 2);
    assert.match(response.data.config.general.logo_url, /^data:image\/png;base64,/);
});

test('admin-config aceita só GET', async () => {
    const response = await callApi(server, '/api/admin-config', { method: 'POST', body: {}, token: await loginAsAdmin(server) });

    assert.equal(response.status, 405);
});

test('get-config não vira admin-config por parâmetro sem sessão', async () => {
    const response = await callApi(server, '/api/get-config?view=admin');

    assert.equal(response.status, 401);
    assert.doesNotMatch(response.text, /webhook|PLACE_ID_FICTICIO/);
});

test('cinco falhas em 15 minutos bloqueiam o IP; acertos não contam', async () => {
    for (let index = 0; index < 8; index += 1) {
        assert.equal((await login(server.password, '203.0.113.1')).status, 200);
    }
    for (let index = 0; index < 5; index += 1) {
        assert.equal((await login('senha-errada', '203.0.113.2')).status, 403);
    }

    const blocked = await login('senha-errada', '203.0.113.2');
    const blockedRight = await login(server.password, '203.0.113.2');
    const otherAddress = await login(server.password, '203.0.113.3');

    assert.equal(blocked.status, 429);
    assert.ok(Number(blocked.headers.get('retry-after')) > 0);
    assert.equal(blockedRight.status, 429);
    assert.equal(blockedRight.data.token, undefined);
    assert.equal(otherAddress.status, 200);
});

test('tentativas em paralelo não passam do limite', async () => {
    const results = await Promise.all(Array.from({ length: 12 }, () => login('senha-errada', '203.0.113.9')));

    assert.equal(results.filter(result => result.status === 403).length, 5);
    assert.equal(results.filter(result => result.status === 429).length, 7);
});

test('limite usa a função SQL quando ela existe e manda só o hash do IP', async () => {
    const calls = [];
    restoreFetch = interceptFetch((url, init) => {
        if (!url.endsWith('/rest/v1/rpc/consume_rate_limit')) return null;
        calls.push(JSON.parse(init.body));
        return new Response(JSON.stringify({ allowed: false, hits: 6, retry_after: 42 }), { status: 200 });
    });
    resetRateLimitMemory();

    const response = await login(server.password, '203.0.113.77');

    assert.equal(response.status, 429);
    assert.equal(response.headers.get('retry-after'), '42');
    assert.match(calls[0].p_key, /^login:[a-f0-9]{32}$/);
    assert.equal(calls[0].p_limit, 5);
    assert.equal(calls[0].p_window_seconds, 900);
    assert.doesNotMatch(JSON.stringify(calls), /203\.0\.113\.77/);
});

test('sem a função SQL o limite cai para a memória e para de consultar o banco', async () => {
    let calls = 0;
    restoreFetch = interceptFetch(url => {
        if (url.endsWith('/rest/v1/rpc/consume_rate_limit')) calls += 1;
        return null;
    });
    resetRateLimitMemory();

    for (let index = 0; index < 5; index += 1) await login('senha-errada', '203.0.113.5');

    assert.equal((await login('senha-errada', '203.0.113.5')).status, 429);
    assert.equal(calls, 1);
});

test('hash scrypt funciona e trocar o hash derruba as sessões antigas', async () => {
    const oldToken = await loginAsAdmin(server);
    process.env.ADMIN_PASSWORD_HASH = createPasswordHash('outra-senha-ficticia');

    assert.equal((await callApi(server, '/api/admin-config', { token: oldToken })).status, 401);
    assert.equal((await login(server.password, '203.0.113.20')).status, 403);

    const newToken = await loginAsAdmin(server, 'outra-senha-ficticia');
    assert.equal((await callApi(server, '/api/admin-config', { token: newToken })).status, 200);
});

test('hash mal formado nunca autentica', () => {
    for (const value of ['scrypt$', 'scrypt$0$8$1$YWJjZGVmZ2g$YWJjZGVmZ2hpamtsbW5vcA', 'scrypt$16384$8$5$$', 'texto']) {
        process.env.ADMIN_PASSWORD_HASH = value;
        assert.equal(isValidAdminPassword('qualquer-senha'), false, value);
    }
});

test('a digitação da senha não aparece na tela e aceita apagar e cancelar', async () => {
    const terminal = () => {
        const input = new EventEmitter();
        const rawModes = [];
        Object.assign(input, {
            setRawMode: value => rawModes.push(value),
            setEncoding() {},
            resume() {},
            pause() {}
        });
        let shown = '';
        const output = { write: text => { shown += text; } };
        return { input, output, rawModes, shown: () => shown };
    };

    const typed = terminal();
    const password = readHidden('Senha: ', typed.input, typed.output);
    for (const chunk of ['segreX', '\u007f', 'do', '\r']) typed.input.emit('data', chunk);

    assert.equal(await password, 'segredo');
    assert.equal(typed.shown(), 'Senha: \n');
    assert.deepEqual(typed.rawModes, [true, false]);

    const cancelled = terminal();
    const pending = readHidden('Senha: ', cancelled.input, cancelled.output);
    cancelled.input.emit('data', 'abc\u0003');

    await assert.rejects(pending, /Cancelado/);
    assert.deepEqual(cancelled.rawModes, [true, false]);
});

test('gerar-hash-senha imprime só o hash e recusa senha curta', () => {
    const run = input => spawnSync(process.execPath, ['scripts/gerar-hash-senha.js', '--stdin'], {
        cwd: ROOT,
        input,
        encoding: 'utf8'
    });

    const result = run('senha-ficticia-123\n');
    const short = run('curta\n');
    const eleven = run('onze-chars!\n');
    const twelve = run('doze-chars!!\n');

    assert.equal(result.status, 0, result.stderr);
    assert.match(result.stdout, /^scrypt\$16384\$8\$5\$[\w-]{22}\$[\w-]{43}\n$/);
    assert.doesNotMatch(result.stdout + result.stderr, /senha-ficticia-123/);
    process.env.ADMIN_PASSWORD_HASH = result.stdout.trim();
    assert.equal(isValidAdminPassword('senha-ficticia-123'), true);
    assert.equal(isValidAdminPassword('senha-ficticia-124'), false);
    assert.equal(short.status, 1);
    assert.equal(short.stdout, '');
    assert.equal(eleven.status, 1);
    assert.equal(eleven.stdout, '');
    assert.match(eleven.stderr, /12 caracteres/);
    assert.equal(twelve.status, 0, twelve.stderr);
});
