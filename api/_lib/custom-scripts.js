// Scripts personalizados do painel: validação no salvamento e injeção na página pública.
// `code` é HTML livre; a validação só recusa o que engoliria o restante da página.
const MAX_SCRIPTS = 20;
const MAX_NAME_LENGTH = 80;
const MAX_TOTAL_BYTES = 100 * 1024;

// Elementos cujo conteúdo não é interpretado como HTML até a própria tag de fechamento.
const RAW_TEXT_ELEMENTS = new Set([
    'iframe', 'noembed', 'noframes', 'noscript', 'script', 'style', 'textarea', 'title', 'xmp'
]);
// Abertos, transformam os scripts seguintes em elementos de SVG ou MathML.
const FOREIGN_ROOTS = new Set(['svg', 'math']);
// Espaço, para o HTML, é só este conjunto.
const SPACE = /[\t\n\f\r ]/;
const NAME_END = /[\t\n\f\r />=]/;
const VALUE_END = /[\t\n\f\r >]/;
const MARKUP = /<[a-zA-Z!?/]/;
const COMMENT_END = /--!?>/g;

// Segue os estados de atributo do HTML a partir do fim do nome da tag. Aspas só valem no começo
// de um valor, e "/>" só fecha a própria tag fora dele. null quando a tag fica aberta.
function findTagEnd(code, from) {
    let index = from;
    const skip = pattern => {
        while (index < code.length && pattern.test(code[index])) index += 1;
    };
    const skipUntil = pattern => {
        while (index < code.length && !pattern.test(code[index])) index += 1;
    };

    while (index < code.length) {
        skip(SPACE);
        if (index >= code.length) break;
        if (code[index] === '>') return { end: index + 1, selfClosing: false };
        if (code[index] === '/') {
            index += 1;
            if (code[index] === '>') return { end: index + 1, selfClosing: true };
            continue;
        }

        index += 1;
        skipUntil(NAME_END);
        skip(SPACE);
        if (code[index] !== '=') continue;
        index += 1;
        skip(SPACE);
        const quote = code[index];
        if (quote === '"' || quote === "'") {
            const closing = code.indexOf(quote, index + 1);
            if (closing === -1) return null;
            index = closing + 1;
        } else {
            skipUntil(VALUE_END);
        }
    }
    return null;
}

// Uma busca só: procurar "-->" e "--!>" separados custa segundos com muitos comentários.
function findCommentEnd(code, from) {
    if (code[from] === '>') return from + 1;
    if (code.startsWith('->', from)) return from + 2;
    COMMENT_END.lastIndex = from;
    return COMMENT_END.exec(code) ? COMMENT_END.lastIndex : -1;
}

// Início e fim da tag que encerra um elemento de texto puro, ou null.
function findRawTextEnd(code, from, name) {
    const closing = new RegExp(`</${name}(?=[\\t\\n\\f\\r />])`, 'gi');
    closing.lastIndex = from;
    const match = closing.exec(code);
    const tag = match && findTagEnd(code, match.index + match[0].length);
    return tag ? { start: match.index, end: tag.end } : null;
}

// <script> segue as regras próprias do HTML: dentro de "<!-- <script>" o primeiro
// </script> não fecha o elemento.
function findScriptEnd(code, from) {
    const tokens = /<!--|-->|<\/script(?=[\t\n\f\r />])|<script(?=[\t\n\f\r />])/gi;
    tokens.lastIndex = from;
    let state = 'data';
    let match;

    while ((match = tokens.exec(code))) {
        const token = match[0].toLowerCase();
        if (token === '<!--') {
            if (state === 'data') state = 'escaped';
            tokens.lastIndex = match.index + 2;
        } else if (token === '-->') {
            state = 'data';
        } else if (token === '<script') {
            if (state === 'escaped') state = 'double';
        } else if (state === 'double') {
            state = 'escaped';
        } else {
            const tag = findTagEnd(code, match.index + match[0].length);
            return tag ? { start: match.index, end: tag.end } : null;
        }
    }
    return null;
}

function withoutCdata(text) {
    let result = '';
    let index = 0;
    for (;;) {
        const start = text.indexOf('<![CDATA[', index);
        const end = start === -1 ? -1 : text.indexOf(']]>', start + 9);
        if (end === -1) return result + text.slice(index);
        result += text.slice(index, start);
        index = end + 3;
    }
}

// Percorre o HTML e devolve a descrição do primeiro trecho que ficaria aberto, ou ''.
function findOpenConstruct(code) {
    const tagPattern = /<(\/?)([a-zA-Z][^\t\n\f\r />]*)/y;
    const foreign = [];
    const openRoots = { svg: 0, math: 0 };
    let templateDepth = 0;
    let index = 0;

    while ((index = code.indexOf('<', index)) !== -1) {
        if (code.startsWith('<!--', index)) {
            index = findCommentEnd(code, index + 4);
            if (index === -1) return 'há um comentário HTML aberto (<!-- sem -->).';
            continue;
        }
        if (foreign.length && code.startsWith('<![CDATA[', index)) {
            const close = code.indexOf(']]>', index + 9);
            if (close === -1 || MARKUP.test(code.slice(index + 9, close))) {
                return 'há uma seção CDATA aberta ou com marcação dentro.';
            }
            index = close + 3;
            continue;
        }

        tagPattern.lastIndex = index;
        const tag = tagPattern.exec(code);
        if (!tag) {
            // <!DOCTYPE>, <? e </ seguido de outra coisa viram comentário até o próximo ">".
            if (['!', '?', '/'].includes(code[index + 1])) {
                index = code.indexOf('>', index + 2);
                if (index === -1) return 'há uma tag sem o ">" de fechamento.';
            }
            index += 1;
            continue;
        }

        const found = findTagEnd(code, index + tag[0].length);
        const closing = tag[1] === '/';
        const name = tag[2].toLowerCase();
        if (!found) {
            return name === 'script'
                ? 'há uma tag <script> sem o fechamento </script>.'
                : 'há uma tag sem o ">" de fechamento.';
        }
        const { end } = found;
        // Só SVG e MathML aceitam tag autofechada; no HTML a barra é ignorada.
        const selfClosed = found.selfClosing && (foreign.length > 0 || FOREIGN_ROOTS.has(name));
        index = end;

        if (name === 'template' && !selfClosed) templateDepth = Math.max(0, templateDepth + (closing ? -1 : 1));
        if (closing) {
            // Só fecha o bloco mais interno. Depois de um <br> ou <p> o navegador já saiu do SVG,
            // e um <math> aberto ali continua aberto mesmo com </svg>.
            if (FOREIGN_ROOTS.has(name) && openRoots[name] > 0) {
                const inner = foreign.pop();
                if (inner !== name) return `há um bloco <${inner}> sem o fechamento </${inner}>.`;
                openRoots[name] -= 1;
            }
            continue;
        }
        if (name === 'plaintext') return 'a tag <plaintext> não é permitida.';
        if (selfClosed) {
            // Em foreignObject, desc ou <p>, o navegador volta ao HTML e ignora a barra:
            // a tag fica aberta e engole o que vem depois.
            if (foreign.length && (RAW_TEXT_ELEMENTS.has(name) || name === 'template')) {
                return `há uma tag <${name}/> dentro de um bloco <${foreign[0]}>: feche com </${name}>.`;
            }
            continue;
        }
        if (FOREIGN_ROOTS.has(name)) {
            foreign.push(name);
            openRoots[name] += 1;
        }
        if (!RAW_TEXT_ELEMENTS.has(name)) continue;

        const rawEnd = name === 'script' && !foreign.length
            ? findScriptEnd(code, end)
            : findRawTextEnd(code, end, name);
        if (!rawEnd) return `há uma tag <${name}> sem o fechamento </${name}>.`;
        // Dentro de SVG e MathML o navegador lê esse conteúdo como marcação.
        if (foreign.length && MARKUP.test(withoutCdata(code.slice(end, rawEnd.start)))) {
            return `há marcação dentro de <${name}> em um bloco <${foreign[0]}>.`;
        }
        index = rawEnd.end;
    }

    if (foreign.length) return `há um bloco <${foreign[0]}> sem o fechamento </${foreign[0]}>.`;
    return templateDepth > 0 ? 'há uma tag <template> sem o fechamento </template>.' : '';
}

function findCodeProblem(code) {
    if (code.includes('\0')) return 'o código contém um caractere nulo.';
    if (/<\/(?:body|html)(?=[\s/>]|$)/i.test(code)) return 'o código não pode conter </body> nem </html>.';
    return findOpenConstruct(code);
}

function inspectCustomScripts(value) {
    const normalized = [];
    const errors = [];
    if (value === undefined || value === null) return { normalized, errors };
    if (!Array.isArray(value)) {
        return { normalized, errors: ['A lista de scripts personalizados é inválida.'] };
    }
    if (value.length > MAX_SCRIPTS) {
        errors.push(`São permitidos no máximo ${MAX_SCRIPTS} scripts personalizados.`);
    }

    const usedIds = new Set();
    let totalBytes = 0;

    value.forEach((item, position) => {
        if (!item || typeof item !== 'object' || Array.isArray(item)) {
            errors.push(`O script ${position + 1} é inválido.`);
            return;
        }

        const name = typeof item.name === 'string' ? item.name.trim() : '';
        const label = name ? `Script "${name.slice(0, MAX_NAME_LENGTH)}"` : `Script ${position + 1}`;
        if (name.length > MAX_NAME_LENGTH) {
            errors.push(`${label}: o nome passa de ${MAX_NAME_LENGTH} caracteres.`);
        }

        const code = item.code === undefined || item.code === null ? '' : item.code;
        if (typeof code !== 'string') {
            errors.push(`${label}: o código deve ser um texto.`);
            return;
        }
        totalBytes += Buffer.byteLength(code, 'utf8');
        const problem = findCodeProblem(code);
        if (problem) errors.push(`${label}: ${problem}`);

        let id = typeof item.id === 'string' || typeof item.id === 'number' ? String(item.id).trim().slice(0, 100) : '';
        if (!id || usedIds.has(id)) {
            id = `script-${position + 1}`;
            while (usedIds.has(id)) id += '-x';
        }
        usedIds.add(id);
        normalized.push({ id, name, code, enabled: item.enabled === true });
    });

    if (totalBytes > MAX_TOTAL_BYTES) {
        errors.push(`Os scripts somam ${Math.ceil(totalBytes / 1024)} KB; o limite é ${MAX_TOTAL_BYTES / 1024} KB.`);
    }

    return { normalized, errors };
}

function renderCustomScripts(config) {
    const scripts = Array.isArray(config?.custom_scripts) ? config.custom_scripts : [];
    return scripts
        .filter(item => item?.enabled === true && typeof item.code === 'string' && item.code.trim())
        // Um item quebrado (gravado por fora do painel) não pode derrubar a página.
        .filter(item => !findCodeProblem(item.code))
        .map(item => item.code)
        .join('\n');
}

// Insere antes do último </body> por fatiamento, sem interpretar "$" do conteúdo.
function injectBeforeBodyEnd(html, snippet) {
    if (!snippet) return html;
    const closing = /<\/body\s*>/gi;
    let position = -1;
    let match;
    while ((match = closing.exec(html))) position = match.index;
    if (position === -1) position = html.length;
    return `${html.slice(0, position)}${snippet}\n${html.slice(position)}`;
}

module.exports = {
    MAX_NAME_LENGTH,
    MAX_SCRIPTS,
    MAX_TOTAL_BYTES,
    injectBeforeBodyEnd,
    inspectCustomScripts,
    renderCustomScripts
};
