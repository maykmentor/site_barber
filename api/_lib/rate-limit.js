// Limite de requisições por IP. Usa a função SQL consume_rate_limit (contagem comum a
// todas as instâncias) e cai para a memória da instância se ela não existir ou falhar.
// O IP só é guardado como hash.
const crypto = require('crypto');
const { getSupabaseCredentials } = require('./supabase-config');

const MAX_MEMORY_ENTRIES = 5000;
const RETRY_DATABASE_AFTER_MS = 5 * 60 * 1000;
const memory = new Map();
let databaseRetryAt = 0;

// Na Vercel, x-real-ip e x-forwarded-for são definidos pela plataforma.
function getClientIp(req) {
    const headers = req.headers || {};
    const forwarded = headers['x-real-ip'] || String(headers['x-forwarded-for'] || '').split(',')[0];
    return String(forwarded || req.socket?.remoteAddress || 'desconhecido').trim();
}

function rateLimitKey(scope, req) {
    const secret = process.env.ADMIN_SESSION_SECRET || process.env.SUPABASE_SERVICE_ROLE_KEY || 'limite-por-ip';
    const digest = crypto.createHmac('sha256', secret).update(getClientIp(req)).digest('hex').slice(0, 32);
    return `${scope}:${digest}`;
}

function pruneMemory(now) {
    for (const [key, entry] of memory) {
        if (entry.resetAt <= now) memory.delete(key);
    }
    for (const key of memory.keys()) {
        if (memory.size < MAX_MEMORY_ENTRIES) break;
        memory.delete(key);
    }
}

function consumeInMemory(key, { limit, windowSeconds, cost }, now) {
    let entry = memory.get(key);
    if (!entry || entry.resetAt <= now) {
        if (memory.size >= MAX_MEMORY_ENTRIES) pruneMemory(now);
        entry = { hits: 0, resetAt: now + windowSeconds * 1000 };
        memory.set(key, entry);
    }
    entry.hits = Math.max(0, entry.hits + cost);
    return { allowed: entry.hits <= limit, retryAfter: Math.max(1, Math.ceil((entry.resetAt - now) / 1000)) };
}

async function consumeInDatabase(key, { limit, windowSeconds, cost }, now) {
    const { url } = getSupabaseCredentials();
    const serviceKey = process.env.SUPABASE_SERVICE_ROLE_KEY;
    if (!url || !serviceKey || now < databaseRetryAt) return null;

    try {
        const response = await fetch(`${url}/rest/v1/rpc/consume_rate_limit`, {
            method: 'POST',
            headers: { apikey: serviceKey, Authorization: `Bearer ${serviceKey}`, 'Content-Type': 'application/json' },
            body: JSON.stringify({ p_key: key, p_limit: limit, p_window_seconds: windowSeconds, p_cost: cost }),
            signal: AbortSignal.timeout(2000)
        });
        // 404: o SQL ainda não foi aplicado. Evita uma chamada perdida a cada requisição.
        if (response.status === 404) databaseRetryAt = now + RETRY_DATABASE_AFTER_MS;
        if (!response.ok) return null;
        const data = await response.json();
        if (typeof data?.allowed !== 'boolean') return null;
        return { allowed: data.allowed, retryAfter: Number(data.retry_after) || windowSeconds };
    } catch (_error) {
        return null;
    }
}

// cost 1 registra uma tentativa; cost -1 devolve uma tentativa que não deve contar.
async function rateLimit(req, { scope, limit, windowSeconds, cost = 1 }) {
    const now = Date.now();
    const key = rateLimitKey(scope, req);
    const options = { limit, windowSeconds, cost };
    return await consumeInDatabase(key, options, now) || consumeInMemory(key, options, now);
}

// Responde 429 e devolve false quando o limite estourou.
async function enforceRateLimit(req, res, options) {
    const result = await rateLimit(req, options);
    if (result.allowed) return true;
    res.setHeader('Retry-After', String(result.retryAfter));
    res.setHeader('Cache-Control', 'no-store');
    res.status(429).json({ success: false, error: 'Muitas tentativas. Aguarde alguns minutos e tente novamente.' });
    return false;
}

function resetRateLimitMemory() {
    memory.clear();
    databaseRetryAt = 0;
}

module.exports = {
    enforceRateLimit,
    getClientIp,
    rateLimit,
    rateLimitKey,
    resetRateLimitMemory
};
