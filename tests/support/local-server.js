#!/usr/bin/env node
// Servidor local do site, sem Vercel, Supabase, Google ou n8n reais.
//
//   node tests/support/local-server.js [porta] [--com-sql] [--latencia=ms]
//
// Interpreta as rotas do vercel.json, executa as funções de api/ e simula em memória
// o Supabase (PostgREST, Storage e RPC) e o Google Places. Toda outra saída de rede é
// bloqueada. Os dados são fictícios; nenhum .env é lido.
// --com-sql simula a função consume_rate_limit já aplicada no banco.
// --latencia atrasa cada resposta do banco, para expor disputas entre gravações.
// Nos testes a Supabase tem endereço no formato real; pelo terminal ela responde neste próprio
// servidor, para o navegador conseguir abrir as imagens enviadas.
// Inspeção: GET /__test/state  ·  POST /__test/reset
const fs = require('fs');
const http = require('http');
const path = require('path');
const crypto = require('crypto');
const { createPngBuffer, dataUrl } = require('./helpers');

const ROOT = path.resolve(__dirname, '..', '..');
const DEFAULT_PORT = 4310;
const ADMIN_PASSWORD = 'admin-local-123';
// O banco real ainda pode guardar o webhook antigo: nenhuma rota deve devolvê-lo.
const LEGACY_WEBHOOK_URL = 'http://webhook-antigo.invalid/exemplo';
const GOOGLE_PLACES_URL = 'https://maps.googleapis.com/maps/api/place/details/json';
const FAKE_SUPABASE_URL = 'https://projeto-ficticio.supabase.co';
const PUBLIC_OBJECT_PREFIX = '/storage/v1/object/public/';
const MAX_BODY_BYTES = 4.5 * 1024 * 1024;

// Nunca lidos pelo servidor, mesmo que alguma rota esteja errada.
const NEVER_SERVE = /(^|\/)(\.env[^/]*|token[^/]*|[^/]*_temp\.js|\.git|\.vercel|\.maestri|node_modules)(\/|$)/i;

const CONTENT_TYPES = {
    '.css': 'text/css; charset=utf-8',
    '.html': 'text/html; charset=utf-8',
    '.ico': 'image/x-icon',
    '.jpg': 'image/jpeg',
    '.js': 'text/javascript; charset=utf-8',
    '.json': 'application/json; charset=utf-8',
    '.png': 'image/png',
    '.svg': 'image/svg+xml',
    '.ttf': 'font/ttf',
    '.txt': 'text/plain; charset=utf-8',
    '.webp': 'image/webp',
    '.woff2': 'font/woff2',
    '.xml': 'application/xml; charset=utf-8'
};

function createFixtureConfig(origin) {
    const logo = dataUrl('image/png', createPngBuffer(64, 64, [255, 197, 98]));
    const photo = dataUrl('image/png', createPngBuffer(320, 240, [70, 60, 45]));
    const photoMobile = dataUrl('image/png', createPngBuffer(160, 200, [90, 75, 55]));
    const item = (id, category, img, title, desc, imgMobile = '') => (
        { id, category, img, img_mobile: imgMobile, title, desc }
    );

    return {
        general: {
            name: 'Barbearia Exemplo (teste local)',
            whatsapp: '+55 65 90000-0000',
            google_rating: '',
            google_reviews_count: '',
            logo_url: logo,
            logo_url_mobile: '',
            instagram_url: 'https://instagram.com/perfil_ficticio_teste',
            facebook_url: ''
        },
        colors: { background: '#0e0e0e', surface: '#131313', primary: '#ffc562', secondary: '#ff9159' },
        hero: {
            title: 'Título do hero de teste',
            subtitle: 'Subtítulo fictício do servidor local.',
            bg_image: 'assets/images/hero-bg.webp',
            bg_image_mobile: '',
            bg_opacity: '25'
        },
        about: {
            section_title: 'Sobre (teste)',
            section_subtitle: 'Texto fictício.',
            problem_title: 'Problema fictício',
            problems: ['Item de problema 1', 'Item de problema 2'],
            solution_title: 'Solução fictícia',
            solutions: ['Item de solução 1', 'Item de solução 2']
        },
        services_section: { title: 'Serviços (teste)', subtitle: 'Valores fictícios.' },
        services: [
            { name: 'Corte teste', desc: 'Descrição fictícia do corte.', price: '40' },
            { name: 'Barba teste', desc: 'Descrição fictícia da barba.', price: '30' },
            { name: 'Combo teste', desc: 'Descrição fictícia do combo.', price: '60' }
        ],
        gallery: [
            item('cortes-0', 'cortes', 'assets/images/corte1.webp', 'Corte 1', 'Fictício'),
            item('cortes-1', 'cortes', photo, 'Corte 2', 'Imagem embutida', photoMobile),
            item('interno-0', 'interno', 'assets/images/interno1.webp', 'Ambiente', 'Fictício'),
            item('externo-0', 'externo', 'assets/images/externo.webp', 'Fachada', 'Fictício'),
            item('clientes-0', 'clientes', 'assets/images/cliente1.webp', 'Cliente', 'Fictício'),
            item('equipe-0', 'equipe', photo, 'Barbeiro Fictício', 'Especialidade fictícia')
        ],
        team_section: {
            title: 'Equipe (teste)',
            subtitle: 'Profissionais fictícios.',
            wa_message_template: 'Olá! Quero agendar com {nome}.'
        },
        location: {
            title: 'Onde estamos (teste)',
            desc: 'Endereço fictício.',
            city: 'Cidade Exemplo - MT',
            address: 'Rua de Teste, 100 - Centro, Cidade Exemplo - MT, 00000-000',
            hours: 'Segunda a Sábado: 09h às 20h',
            directions_url: '',
            map_iframe: ''
        },
        seo: { canonical_url: `${origin}/` },
        integrations: {
            gtm_id: 'GTM-TESTE00',
            webhook_url: LEGACY_WEBHOOK_URL,
            places_key: 'chave-ficticia-local',
            places_id: 'PLACE_ID_FICTICIO'
        },
        buttons: {},
        custom_scripts: [
            { id: 'script-ativo', name: 'Marcador ativo', code: '<script>window.__scriptDeTeste = "$&";</script>', enabled: true },
            { id: 'script-inativo', name: 'Marcador desligado', code: '<script>window.__naoDeveRodar = true;</script>', enabled: false }
        ]
    };
}

function createStore(origin) {
    return {
        rows: new Map([['barber_config', createFixtureConfig(origin)]]),
        rateLimits: new Map(),
        buckets: new Map(),
        objects: new Map(),
        googleCalls: [],
        blockedRequests: []
    };
}

function jsonResponse(status, body) {
    return new Response(body === undefined ? null : JSON.stringify(body), {
        status,
        headers: { 'Content-Type': 'application/json' }
    });
}

// Filtros do PostgREST usados pelo projeto: id=eq.x e dados->>chave=eq.x|is.null.
// Filtro que o simulador não conhece é erro, para nunca casar com tudo por engano.
function selectRows(store, url) {
    const filters = [...url.searchParams].filter(([name]) => name !== 'select');
    return [...store.rows].filter(([id, dados]) => filters.every(([column, condition]) => {
        const path = /^dados->>(\w+)$/.exec(column);
        if (column !== 'id' && !path) throw new Error(`Filtro não simulado: ${column}`);
        const value = path ? dados?.[path[1]] : id;
        const missing = value === undefined || value === null;
        if (condition === 'is.null') return missing;
        if (!condition.startsWith('eq.')) throw new Error(`Operador não simulado: ${condition}`);
        // ->> devolve texto, como no Postgres.
        return !missing && (typeof value === 'string' ? value : JSON.stringify(value)) === condition.slice(3);
    }));
}

function consumeRateLimit(store, body) {
    const { p_key: key, p_limit: limit, p_window_seconds: seconds, p_cost: cost = 1 } = body;
    const now = Date.now();
    let entry = store.rateLimits.get(key);
    if (!entry || entry.start + seconds * 1000 <= now) entry = { start: now, hits: 0 };
    entry.hits = Math.max(0, entry.hits + cost);
    store.rateLimits.set(key, entry);
    return {
        allowed: entry.hits <= limit,
        hits: entry.hits,
        retry_after: Math.max(1, Math.ceil((entry.start + seconds * 1000 - now) / 1000))
    };
}

function handleDatabase(store, url, method, headers, body, options) {
    const table = url.pathname.slice('/rest/v1/'.length);

    if (table === 'rpc/consume_rate_limit') {
        if (!options.sqlRateLimit) {
            return jsonResponse(404, { code: 'PGRST202', message: 'Could not find the function' });
        }
        return jsonResponse(200, consumeRateLimit(store, JSON.parse(body)));
    }

    if (table !== 'configuracoes') return jsonResponse(404, { message: 'tabela não simulada' });

    const prefer = headers.get('prefer') || '';
    const representation = prefer.includes('return=representation');
    const columns = url.searchParams.get('select');
    const view = ([id, dados]) => (columns === 'id' ? { id } : columns === 'dados' ? { dados } : { id, dados });

    if (method === 'GET') return jsonResponse(200, structuredClone(selectRows(store, url).map(view)));

    if (method === 'PATCH') {
        const changes = JSON.parse(body);
        const matched = selectRows(store, url);
        for (const [id] of matched) store.rows.set(id, structuredClone(changes.dados));
        if (!representation) return new Response(null, { status: 204 });
        return jsonResponse(200, matched.map(([id]) => view([id, store.rows.get(id)])));
    }

    if (method === 'POST') {
        const row = JSON.parse(body);
        if (store.rows.has(row.id)) {
            if (prefer.includes('resolution=ignore-duplicates')) return jsonResponse(201, representation ? [] : undefined);
            if (!prefer.includes('resolution=merge-duplicates')) {
                return jsonResponse(409, { code: '23505', message: 'duplicate key value violates unique constraint' });
            }
        }
        store.rows.set(row.id, row.dados);
        return jsonResponse(201, representation ? [view([row.id, row.dados])] : undefined);
    }

    return jsonResponse(405, { message: 'método não simulado' });
}

function handleStorage(store, url, method, headers, body) {
    const rest = url.pathname.slice('/storage/v1/'.length);
    const [kind, ...segments] = rest.split('/').map(decodeURIComponent);

    if (kind === 'bucket') {
        const id = segments[0];
        if (method === 'GET') {
            return store.buckets.has(id)
                ? jsonResponse(200, store.buckets.get(id))
                : jsonResponse(404, { statusCode: '404', message: 'Bucket not found' });
        }
        const data = JSON.parse(body);
        const bucketId = id || data.id;
        if (method === 'POST' && store.buckets.has(bucketId)) return jsonResponse(409, { message: 'exists' });
        store.buckets.set(bucketId, { ...store.buckets.get(bucketId), ...data, id: bucketId });
        return jsonResponse(200, { name: bucketId });
    }

    if (kind === 'object') {
        const [bucketId, ...objectPath] = segments;
        const bucket = store.buckets.get(bucketId);
        if (!bucket) return jsonResponse(404, { statusCode: '404', message: 'Bucket not found' });
        if (method === 'DELETE') {
            for (const prefix of JSON.parse(body).prefixes || []) store.objects.delete(`${bucketId}/${prefix}`);
            return jsonResponse(200, []);
        }
        const bytes = Buffer.from(body);
        const type = headers.get('content-type');
        if (bucket.file_size_limit && bytes.length > Number(bucket.file_size_limit)) {
            return jsonResponse(413, { message: 'payload too large' });
        }
        if (bucket.allowed_mime_types && !bucket.allowed_mime_types.includes(type)) {
            return jsonResponse(415, { message: 'mime type not supported' });
        }
        // Como o Supabase, guarda o cache pedido no envio e o repete ao servir o arquivo.
        const cacheControl = headers.get('cache-control') || 'no-cache';
        store.objects.set(`${bucketId}/${objectPath.join('/')}`, { bytes, type, cacheControl });
        return jsonResponse(200, { Key: `${bucketId}/${objectPath.join('/')}` });
    }

    return jsonResponse(404, { message: 'rota de storage não simulada' });
}

function handleGooglePlaces(store, url, origin) {
    const key = url.searchParams.get('key');
    store.googleCalls.push({ params: Object.fromEntries(url.searchParams) });
    if (key === 'chave-invalida') {
        return jsonResponse(200, { status: 'REQUEST_DENIED', error_message: 'The provided API key is invalid.' });
    }
    const review = (number, rating, when, text) => ({
        author_name: `Cliente Fictício ${number}`,
        author_url: `${origin}/autor-ficticio-${number}`,
        profile_photo_url: `${origin}/assets/images/cliente1.webp`,
        rating,
        relative_time_description: when,
        text,
        // Campos que o Google também envia e que a API não deve repassar.
        language: 'pt-BR',
        time: 1700000000 + number
    });
    return jsonResponse(200, {
        status: 'OK',
        result: {
            name: 'Barbearia Exemplo (teste local)',
            rating: 4.8,
            user_ratings_total: 12,
            reviews: [
                review(1, 5, 'há uma semana', '[TESTE] Depoimento fictício do servidor local.'),
                review(2, 5, 'há um mês', ''),
                review(3, 4, 'há dois meses', '[TESTE] Segundo depoimento fictício.')
            ]
        }
    });
}

function findPublicObject(store, pathname) {
    return store.objects.get(safeDecode(pathname.slice(PUBLIC_OBJECT_PREFIX.length)));
}

function publicObjectResponse(store, url, method) {
    const object = findPublicObject(store, url.pathname);
    if (!object) return jsonResponse(404, { message: 'Object not found' });
    return new Response(method === 'HEAD' ? null : object.bytes, {
        headers: { 'Content-Type': object.type, 'Cache-Control': object.cacheControl }
    });
}

// Atraso do banco: respeita o sinal de cancelamento de quem chamou, como o fetch real.
function wait(ms, signal) {
    if (!ms) return Promise.resolve();
    return new Promise((resolve, reject) => {
        if (signal?.aborted) return reject(signal.reason);
        const timer = setTimeout(resolve, ms);
        signal?.addEventListener('abort', () => {
            clearTimeout(timer);
            reject(signal.reason);
        }, { once: true });
    });
}

function createFetchStub(originalFetch, origin, getStore, options) {
    const supabaseOrigin = new URL(options.supabaseUrl).origin;

    return async function localFetch(input, init = {}) {
        const url = new URL(input instanceof Request ? input.url : String(input));
        const method = String(init.method || (input instanceof Request ? input.method : 'GET')).toUpperCase();
        const headers = new Headers(init.headers || {});
        const store = getStore();

        if (url.origin === supabaseOrigin && url.pathname.startsWith('/rest/v1/')) {
            await wait(options.latencyMs, init.signal);
            return handleDatabase(store, url, method, headers, init.body, options);
        }
        if (url.origin === supabaseOrigin && url.pathname.startsWith('/storage/v1/')) {
            if (url.pathname.startsWith(PUBLIC_OBJECT_PREFIX)) return publicObjectResponse(store, url, method);
            return handleStorage(store, url, method, headers, init.body);
        }
        if (url.origin === origin) return originalFetch(input, init);
        if (`${url.origin}${url.pathname}` === GOOGLE_PLACES_URL) return handleGooglePlaces(store, url, origin);
        store.blockedRequests.push(url.href);
        throw new TypeError(`Rede externa bloqueada no servidor local: ${url.host}`);
    };
}

function applyEnvironment(supabaseUrl) {
    const values = {
        SUPABASE_URL: supabaseUrl,
        SUPABASE_SERVICE_ROLE_KEY: 'chave-de-servico-local',
        SUPABASE_CONFIG_ID: 'barber_config',
        ADMIN_PASSWORD_HASH: crypto.createHash('sha256').update(ADMIN_PASSWORD).digest('hex'),
        ADMIN_SESSION_SECRET: 'segredo-de-sessao-local',
        SUPABASE_ANON_KEY: undefined,
        GOOGLE_PLACES_API_KEY: undefined
    };
    const previous = {};
    for (const [name, value] of Object.entries(values)) {
        previous[name] = process.env[name];
        if (value === undefined) delete process.env[name];
        else process.env[name] = value;
    }
    return () => {
        for (const [name, value] of Object.entries(previous)) {
            if (value === undefined) delete process.env[name];
            else process.env[name] = value;
        }
    };
}

function isFile(file) {
    try {
        return fs.statSync(file).isFile();
    } catch (_error) {
        return false;
    }
}

function safeDecode(pathname) {
    try {
        return decodeURIComponent(pathname);
    } catch (_error) {
        return null;
    }
}

function findStatic(pathname, cleanUrls) {
    const decoded = safeDecode(pathname);
    if (decoded === null || decoded.includes('\0') || decoded.includes('\\') || NEVER_SERVE.test(decoded)) return null;
    if (decoded === '/api' || decoded.startsWith('/api/')) return null;
    const file = path.join(ROOT, decoded);
    if (file !== ROOT && !file.startsWith(ROOT + path.sep)) return null;
    if (isFile(file)) return file;
    if (cleanUrls && isFile(`${file}.html`)) return `${file}.html`;
    if (isFile(path.join(file, 'index.html'))) return path.join(file, 'index.html');
    return null;
}

function findFunction(pathname) {
    const match = pathname.match(/^\/api\/([a-z0-9-]+)\/?$/i);
    if (!match) return null;
    const file = path.join(ROOT, 'api', `${match[1]}.js`);
    return isFile(file) ? file : null;
}

function readBody(req) {
    return new Promise((resolve, reject) => {
        const chunks = [];
        let size = 0;
        req.on('data', chunk => {
            size += chunk.length;
            if (size <= MAX_BODY_BYTES) chunks.push(chunk);
        });
        req.on('end', () => resolve(size > MAX_BODY_BYTES ? null : Buffer.concat(chunks)));
        req.on('error', reject);
    });
}

// Mesmo comportamento dos helpers da Vercel: corpo interpretado conforme o Content-Type,
// e JSON inválido só estoura quando a função acessa req.body.
function attachBody(req, buffer) {
    const type = String(req.headers['content-type'] || '').split(';')[0].trim().toLowerCase();
    Object.defineProperty(req, 'body', {
        configurable: true,
        get() {
            if (buffer.length === 0) return undefined;
            const text = buffer.toString('utf8');
            if (type === 'application/json') return JSON.parse(text);
            if (type === 'text/plain') return text;
            if (type === 'application/x-www-form-urlencoded') return Object.fromEntries(new URLSearchParams(text));
            return buffer;
        }
    });
}

function decorateResponse(res) {
    res.status = code => {
        res.statusCode = code;
        return res;
    };
    res.json = value => {
        if (!res.getHeader('content-type')) res.setHeader('Content-Type', 'application/json; charset=utf-8');
        res.end(JSON.stringify(value));
        return res;
    };
    res.send = value => (typeof value === 'object' && !Buffer.isBuffer(value) ? res.json(value) : (res.end(value), res));
}

async function runFunction(file, req, res, query) {
    const body = ['GET', 'HEAD'].includes(req.method) ? Buffer.alloc(0) : await readBody(req);
    if (body === null) {
        res.statusCode = 413;
        res.end('Payload Too Large');
        return;
    }
    attachBody(req, body);
    req.query = query;
    decorateResponse(res);
    req.headers['x-forwarded-proto'] ||= 'http';
    req.headers['x-forwarded-host'] ||= req.headers.host;
    await require(file)(req, res);
}

function serveFile(res, method, file) {
    const content = fs.readFileSync(file);
    res.setHeader('Content-Type', CONTENT_TYPES[path.extname(file).toLowerCase()] || 'application/octet-stream');
    res.setHeader('Content-Length', content.length);
    res.end(method === 'HEAD' ? undefined : content);
}

function conditionMatches(condition, req, url) {
    const values = {
        query: () => url.searchParams.get(condition.key),
        header: () => req.headers[String(condition.key).toLowerCase()] ?? null,
        host: () => req.headers.host ?? null,
        cookie: () => new RegExp(`(?:^|; )${condition.key}=([^;]*)`).exec(req.headers.cookie || '')?.[1] ?? null
    };
    const value = values[condition.type]?.() ?? null;
    if (value === null) return false;
    return condition.value === undefined || new RegExp(`^${condition.value}$`).test(value);
}

function substitute(template, match) {
    return String(template).replace(/\$(\d+)/g, (_all, index) => match[Number(index)] || '');
}

async function routeRequest(req, res, origin) {
    const url = new URL(req.url, origin);
    const vercel = JSON.parse(fs.readFileSync(path.join(ROOT, 'vercel.json'), 'utf8'));
    let pathname = url.pathname;
    const query = Object.fromEntries(url.searchParams);

    if (vercel.cleanUrls && /\.html$/i.test(pathname) && findStatic(pathname, false)) {
        const clean = pathname.replace(/\.html$/i, '').replace(/\/index$/, '') || '/';
        res.statusCode = 308;
        res.setHeader('Location', `${clean}${url.search}`);
        res.end();
        return;
    }

    const respond = async (target, targetQuery) => {
        const handler = findFunction(target);
        if (handler) {
            await runFunction(handler, req, res, targetQuery);
            return true;
        }
        const file = findStatic(target, vercel.cleanUrls);
        if (file) {
            serveFile(res, req.method, file);
            return true;
        }
        return false;
    };
    const notFound = () => {
        res.statusCode = 404;
        res.setHeader('Content-Type', 'text/plain; charset=utf-8');
        res.end('404: NOT_FOUND');
    };

    for (const route of vercel.routes || []) {
        if (route.handle === 'filesystem') {
            if (await respond(pathname, query)) return;
            continue;
        }
        const source = `${route.src.startsWith('^') ? '' : '^'}${route.src}${route.src.endsWith('$') ? '' : '$'}`;
        const match = new RegExp(source).exec(pathname);
        if (!match) continue;
        if (route.has && !route.has.every(item => conditionMatches(item, req, url))) continue;
        if (route.missing && route.missing.some(item => conditionMatches(item, req, url))) continue;

        for (const [name, value] of Object.entries(route.headers || {})) {
            res.setHeader(name, substitute(value, match));
        }
        if (route.continue) continue;
        if (route.dest) {
            const destination = new URL(substitute(route.dest, match), origin);
            const merged = { ...query, ...Object.fromEntries(destination.searchParams) };
            if (!await respond(destination.pathname, merged)) notFound();
            return;
        }
        if (route.status) {
            res.statusCode = route.status;
            if (route.status >= 400) res.setHeader('Content-Type', 'text/plain; charset=utf-8');
            res.end(route.status === 404 ? '404: NOT_FOUND' : undefined);
            return;
        }
        break;
    }

    if (!await respond(pathname, query)) notFound();
}

function sendPublicObject(store, req, res, pathname) {
    const object = req.method === 'GET' ? findPublicObject(store, pathname) : null;
    if (!object) {
        res.statusCode = 404;
        res.end('404: NOT_FOUND');
        return;
    }
    res.setHeader('Content-Type', object.type);
    res.setHeader('Cache-Control', object.cacheControl);
    res.end(object.bytes);
}

function describeState(store) {
    return {
        config: store.rows.get('barber_config'),
        googleCalls: store.googleCalls,
        buckets: [...store.buckets.values()],
        objects: [...store.objects.entries()].map(([key, value]) => ({ key, type: value.type, bytes: value.bytes.length })),
        blockedRequests: store.blockedRequests
    };
}

// Limites e leituras guardados na memória das funções voltam ao zero junto com os dados.
function resetFunctionMemory() {
    const rateLimit = path.join(ROOT, 'api', '_lib', 'rate-limit.js');
    if (isFile(rateLimit)) require(rateLimit).resetRateLimitMemory();
    const supabaseConfig = path.join(ROOT, 'api', '_lib', 'supabase-config.js');
    if (isFile(supabaseConfig)) require(supabaseConfig).resetSharedConfig?.();
}

async function startLocalServer({ port = 0, sqlRateLimit = false, quiet = true, latencyMs = 0, supabaseUrl = FAKE_SUPABASE_URL } = {}) {
    let store;
    let origin;
    const options = { sqlRateLimit, latencyMs, supabaseUrl };
    const reset = () => {
        store = createStore(origin);
        options.latencyMs = latencyMs;
        resetFunctionMemory();
    };

    const server = http.createServer(async (req, res) => {
        try {
            const url = new URL(req.url, origin);
            if (url.pathname.startsWith(PUBLIC_OBJECT_PREFIX)) return sendPublicObject(store, req, res, url.pathname);
            if (url.pathname === '/__test/state') {
                res.setHeader('Content-Type', 'application/json; charset=utf-8');
                return res.end(JSON.stringify(describeState(store)));
            }
            if (url.pathname === '/__test/reset' && req.method === 'POST') {
                reset();
                res.statusCode = 204;
                return res.end();
            }
            await routeRequest(req, res, origin);
            if (!quiet) console.log(`${res.statusCode} ${req.method} ${url.pathname}${url.search}`);
        } catch (error) {
            console.error(`Falha no servidor local em ${req.method} ${req.url}:`, error);
            if (!res.headersSent) res.statusCode = 500;
            res.end();
        }
    });

    await new Promise((resolve, reject) => {
        server.once('error', reject);
        server.listen(port, '127.0.0.1', resolve);
    });
    origin = `http://127.0.0.1:${server.address().port}`;
    store = createStore(origin);

    const previousDirectory = process.cwd();
    process.chdir(ROOT);
    // 'local': a Supabase responde no próprio servidor (mesmos caminhos do endereço real).
    if (options.supabaseUrl === 'local') options.supabaseUrl = origin;
    const restoreEnvironment = applyEnvironment(options.supabaseUrl);
    const originalFetch = global.fetch;
    global.fetch = createFetchStub(originalFetch, origin, () => store, options);
    resetFunctionMemory();

    return {
        url: origin,
        supabaseUrl: options.supabaseUrl,
        password: ADMIN_PASSWORD,
        get store() {
            return store;
        },
        set latencyMs(value) {
            options.latencyMs = value;
        },
        reset,
        async close() {
            global.fetch = originalFetch;
            restoreEnvironment();
            process.chdir(previousDirectory);
            server.closeAllConnections();
            await new Promise(resolve => server.close(resolve));
        }
    };
}

module.exports = { ADMIN_PASSWORD, LEGACY_WEBHOOK_URL, createFixtureConfig, startLocalServer };

if (require.main === module) {
    const args = process.argv.slice(2);
    const numeric = args.map(arg => arg.replace(/^--(?:port|porta)=/, '')).find(arg => /^\d+$/.test(arg));
    const latency = args.map(arg => /^--latencia=(\d+)$/.exec(arg)?.[1]).find(Boolean);
    startLocalServer({
        port: numeric === undefined ? DEFAULT_PORT : Number(numeric),
        sqlRateLimit: args.includes('--com-sql'),
        latencyMs: Number(latency || 0),
        supabaseUrl: 'local',
        quiet: false
    }).then(server => {
        console.log(`Site:   ${server.url}/`);
        console.log(`Painel: ${server.url}/admin   (senha fictícia: ${ADMIN_PASSWORD})`);
        console.log(`Estado: ${server.url}/__test/state`);
        console.log('Ctrl+C encerra. Reinicie após editar api/ ou index.html.');
    }).catch(error => {
        console.error('Não foi possível iniciar o servidor local:', error.message);
        process.exitCode = 1;
    });
}
