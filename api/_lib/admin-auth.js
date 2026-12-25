const crypto = require('crypto');

const SESSION_TTL_SECONDS = 8 * 60 * 60;
// Parâmetros de novos hashes: 16 MB de memória por tentativa (N=2^14, r=8, p=5).
const SCRYPT = { N: 16384, r: 8, p: 5, keyLength: 32 };

function getPasswordHash() {
    return String(process.env.ADMIN_PASSWORD_HASH || '').trim();
}

function derivePassword(password, salt, keyLength, { N, r, p }) {
    return crypto.scryptSync(password, salt, keyLength, { N, r, p, maxmem: 256 * N * r });
}

// Formato: scrypt$N$r$p$sal$hash (sal e hash em base64url).
function createPasswordHash(password, salt = crypto.randomBytes(16)) {
    const hash = derivePassword(password, salt, SCRYPT.keyLength, SCRYPT);
    return ['scrypt', SCRYPT.N, SCRYPT.r, SCRYPT.p, salt.toString('base64url'), hash.toString('base64url')].join('$');
}

function parseScryptHash(value) {
    const parts = value.split('$');
    if (parts.length !== 6 || parts[0] !== 'scrypt') return null;
    const [N, r, p] = parts.slice(1, 4).map(Number);
    const powerOfTwo = Number.isInteger(N) && N > 1 && N <= 2 ** 17 && (N & (N - 1)) === 0;
    if (!powerOfTwo || !(r >= 1 && r <= 16) || !(p >= 1 && p <= 16)) return null;
    const salt = Buffer.from(parts[4], 'base64url');
    const hash = Buffer.from(parts[5], 'base64url');
    return salt.length >= 8 && hash.length >= 16 ? { N, r, p, salt, hash } : null;
}

// Aceita scrypt$... e o SHA-256 em hexadecimal usado até aqui.
function isValidAdminPassword(password) {
    if (typeof password !== 'string' || !password || password.length > 1024) return false;
    const stored = getPasswordHash();

    if (stored.startsWith('scrypt$')) {
        const parsed = parseScryptHash(stored);
        if (!parsed) return false;
        const derived = derivePassword(password, parsed.salt, parsed.hash.length, parsed);
        return crypto.timingSafeEqual(derived, parsed.hash);
    }

    if (!/^[a-f0-9]{64}$/i.test(stored)) return false;
    const entered = crypto.createHash('sha256').update(password).digest();
    return crypto.timingSafeEqual(entered, Buffer.from(stored, 'hex'));
}

// A chave de assinatura depende do hash da senha: trocar a senha derruba as sessões.
function getSessionSecret() {
    const base = process.env.ADMIN_SESSION_SECRET || process.env.SUPABASE_SERVICE_ROLE_KEY || '';
    const passwordHash = getPasswordHash();
    if (!base || !passwordHash) return '';
    return crypto.createHmac('sha256', base).update(`sessao-admin:${passwordHash}`).digest('base64url');
}

function sign(value, secret) {
    return crypto.createHmac('sha256', secret).update(value).digest('base64url');
}

function createAdminSession(now = Date.now()) {
    const secret = getSessionSecret();
    if (!secret) throw new Error('Segredo de sessão administrativa não configurado.');
    const payload = Buffer.from(JSON.stringify({
        scope: 'admin',
        configId: process.env.SUPABASE_CONFIG_ID || 'barber_config',
        exp: Math.floor(now / 1000) + SESSION_TTL_SECONDS
    })).toString('base64url');
    return `${payload}.${sign(payload, secret)}`;
}

function verifyAdminSession(token, now = Date.now()) {
    if (typeof token !== 'string' || !token.includes('.')) return false;
    const secret = getSessionSecret();
    if (!secret) return false;
    const [payload, signature, extra] = token.split('.');
    if (!payload || !signature || extra) return false;
    // timingSafeEqual exige o mesmo tamanho em bytes, não em caracteres.
    const received = Buffer.from(signature);
    const expected = Buffer.from(sign(payload, secret));
    if (received.length !== expected.length || !crypto.timingSafeEqual(received, expected)) return false;

    try {
        const data = JSON.parse(Buffer.from(payload, 'base64url').toString('utf8'));
        return data.scope === 'admin'
            && data.configId === (process.env.SUPABASE_CONFIG_ID || 'barber_config')
            && Number.isInteger(data.exp)
            && data.exp > Math.floor(now / 1000);
    } catch (_error) {
        return false;
    }
}

function getBearerToken(req) {
    const authorization = req.headers?.authorization || req.headers?.Authorization || '';
    const match = authorization.match(/^Bearer\s+(.+)$/i);
    return match ? match[1] : '';
}

function isAuthorizedAdminRequest(req) {
    return verifyAdminSession(getBearerToken(req));
}

module.exports = {
    createAdminSession,
    createPasswordHash,
    getBearerToken,
    isAuthorizedAdminRequest,
    isValidAdminPassword,
    verifyAdminSession
};
