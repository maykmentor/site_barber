const assert = require('node:assert/strict');
const { test } = require('node:test');

const {
    MAX_NAME_LENGTH,
    MAX_SCRIPTS,
    MAX_TOTAL_BYTES,
    injectBeforeBodyEnd,
    inspectCustomScripts,
    renderCustomScripts
} = require('../api/_lib/custom-scripts');

const script = (code, extra = {}) => ({ id: 'a', name: 'Pixel', code, enabled: true, ...extra });

function errorsFor(code, extra) {
    return inspectCustomScripts([script(code, extra)]).errors;
}

test('lista ausente é válida e valor que não é lista é rejeitado', () => {
    assert.deepEqual(inspectCustomScripts(undefined), { normalized: [], errors: [] });
    assert.deepEqual(inspectCustomScripts(null), { normalized: [], errors: [] });
    assert.equal(inspectCustomScripts('<script></script>').errors.length, 1);
    assert.equal(inspectCustomScripts([null]).errors.length, 1);
    assert.equal(inspectCustomScripts([script(12)]).errors.length, 1);
});

test('normalização mantém só campos conhecidos e ativa apenas com enabled true', () => {
    const { normalized, errors } = inspectCustomScripts([
        { id: 'x', name: '  GA4  ', code: '<script></script>', enabled: true, extra: 'fora' },
        { id: 'x', name: 'Repetido', code: '', enabled: 'true' },
        { code: '<noscript></noscript>' }
    ]);

    assert.deepEqual(errors, []);
    assert.deepEqual(normalized[0], { id: 'x', name: 'GA4', code: '<script></script>', enabled: true });
    assert.equal(normalized[1].enabled, false);
    assert.equal(normalized[2].enabled, false);
    assert.equal(new Set(normalized.map(item => item.id)).size, 3);
});

test('HTML livre legítimo é aceito', () => {
    const valid = [
        '<script async src="https://example.com/tag.js"></script>\n<script>window.a = window.a || [];</script>',
        '<!-- Meta Pixel -->\n<script>!function(f){f.fbq=1}(window);</script>\n<noscript><img height="1" src="https://example.com/x?a=1&b=2"/></noscript>',
        '<script>var s = "</div>" + "<" + "p>"; if (1 < 2) { s = ">"; }</script>',
        '<script><!--\ndocument.write("<script><\\/script>");\n//--></script>',
        '<script><!--<script></script></script>',
        '<script type="application/ld+json">{"a": ">"}</script>',
        '<div data-x="a > b" title=it\'s>texto a < b</div>',
        '<style>.a{content:">"}</style><template><p>modelo</p></template>',
        '<SCRIPT>1</SCRIPT >',
        '<!-->aviso<!---> texto'
    ];
    for (const code of valid) assert.deepEqual(errorsFor(code), [], code);
});

test('código que quebraria a página é rejeitado com o nome do item', () => {
    const invalid = {
        'caractere nulo': '<script>\0</script>',
        'fecha o body': '<script></script></body>',
        'fecha o html': '</HTML >',
        'script sem fechamento': '<script>alert(1)',
        'script autofechado': '<script src="a.js" />',
        'tag de script incompleta': '<script src="a.js"',
        'script preso em escape duplo': '<script><!--<script></script>',
        'comentário aberto': '<!-- aviso <script></script>',
        'tag sem sinal de maior': '<img src="x.png"',
        'aspas abertas': '<div title="x></div>',
        'style sem fechamento': '<style>.a{}',
        'noscript sem fechamento': '<noscript><img src="x">',
        'iframe sem fechamento': '<iframe src="x">',
        'textarea sem fechamento': '<textarea>',
        'template sem fechamento': '<template><p></p>',
        'plaintext': '<plaintext>'
    };

    for (const [label, code] of Object.entries(invalid)) {
        const errors = errorsFor(code, { name: 'Meu pixel' });
        assert.equal(errors.length, 1, label);
        assert.match(errors[0], /Meu pixel/, label);
    }
});

test('limites de quantidade, nome e tamanho', () => {
    const many = Array.from({ length: MAX_SCRIPTS + 1 }, (_unused, index) => ({ id: `s${index}`, code: '' }));
    assert.equal(inspectCustomScripts(many).errors.length, 1);
    assert.deepEqual(inspectCustomScripts(many.slice(0, MAX_SCRIPTS)).errors, []);

    assert.deepEqual(errorsFor('', { name: 'n'.repeat(MAX_NAME_LENGTH) }), []);
    assert.equal(errorsFor('', { name: 'n'.repeat(MAX_NAME_LENGTH + 1) }).length, 1);

    const half = 'a'.repeat(MAX_TOTAL_BYTES / 2);
    const exact = inspectCustomScripts([{ id: '1', code: half }, { id: '2', code: half }]);
    assert.deepEqual(exact.errors, []);
    const over = inspectCustomScripts([{ id: '1', code: half }, { id: '2', code: `${half}b` }]);
    assert.equal(over.errors.length, 1);
    // O limite conta bytes, não caracteres.
    assert.equal(inspectCustomScripts([{ id: '1', code: 'é'.repeat(MAX_TOTAL_BYTES / 2 + 1) }]).errors.length, 1);
});

test('renderiza só os ativos, na ordem, e ignora código quebrado salvo por fora', () => {
    const html = renderCustomScripts({
        custom_scripts: [
            { code: '<script>1</script>', enabled: true },
            { code: '<script>2</script>', enabled: false },
            { code: '<script>3', enabled: true },
            { code: '<script>4</script>', enabled: true },
            null
        ]
    });

    assert.equal(html, '<script>1</script>\n<script>4</script>');
    assert.equal(renderCustomScripts(null), '');
    assert.equal(renderCustomScripts({ custom_scripts: 'x' }), '');
});

// O que foi salvo é o que vai para a página: sem adiar, sem reescrever, na mesma ordem.
test('cada script sai exatamente como foi salvo, sem defer, async ou type acrescentados', () => {
    const codes = [
        '<!-- Pixel -->\r\n<script>\r\n\tfbq("init", \'$& $1 $$\');\r\n</script>\r\n',
        '  <SCRIPT src=https://example.com/a.js></SCRIPT>  ',
        '<script defer src="https://example.com/b.js" data-x=\'ç a > b\'></script>\n<noscript><img src="https://example.com/p?a=1&b=2"/></noscript>',
        '<script>var i = "data:image/png;base64,AAAA"; var m = "/api/media?ref=hero.bg_image&v=1";</script>'
    ];
    const rendered = renderCustomScripts({ custom_scripts: codes.map(code => ({ code, enabled: true })) });

    assert.equal(rendered, codes.join('\n'));
    assert.equal(injectBeforeBodyEnd('<body><p>x</p></body>', rendered), `<body><p>x</p>${codes.join('\n')}\n</body>`);
});

test('injeta antes do último </body> sem interpretar cifrão', () => {
    const page = '<body><script>var a = "</body>";</script><p>fim</p></BODY></html>';
    const snippet = "<script>var x = '$& $1 $$ $` $\\'';</script>";

    const result = injectBeforeBodyEnd(page, snippet);

    assert.equal(result, `<body><script>var a = "</body>";</script><p>fim</p>${snippet}\n</BODY></html>`);
    assert.equal(injectBeforeBodyEnd(page, ''), page);
    assert.equal(injectBeforeBodyEnd('<p>sem corpo</p>', 'S'), '<p>sem corpo</p>S\n');
});
