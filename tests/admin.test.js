// Painel: checagens por leitura do arquivo. O comportamento é conferido no navegador.
const assert = require('node:assert/strict');
const crypto = require('node:crypto');
const fs = require('node:fs');
const path = require('node:path');
const test = require('node:test');

const root = path.join(__dirname, '..');
const read = file => fs.readFileSync(path.join(root, file), 'utf8');

test('painel carrega o modelo com a versão do conteúdo atual', () => {
    const hash = crypto.createHash('sha256').update(fs.readFileSync(path.join(root, 'assets/js/default-config.js'))).digest('hex').slice(0, 10);
    assert.ok(read('admin.html').includes(`/assets/js/default-config.js?v=${hash}"`), `use ?v=${hash} em admin.html`);
});

test('campo do painel nunca é completado com texto do modelo', () => {
    assert.doesNotMatch(read('admin.html'), /\|\|\s*DEFAULT_CONFIG\.(?!robots)/);
});

test('painel não usa o webhook nem guarda a configuração no navegador', () => {
    const admin = read('admin.html');
    assert.doesNotMatch(admin, /i-webhook|test-webhook/);
    assert.doesNotMatch(admin, /localStorage\.setItem/);
});
