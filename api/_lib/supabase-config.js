const crypto = require('crypto');

// Muda a cada gravação; é a condição que o banco confere antes de aceitar a próxima.
const REVISION_KEY = '_revision';

function getSupabaseCredentials() {
    return {
        url: process.env.SUPABASE_URL,
        key: process.env.SUPABASE_SERVICE_ROLE_KEY || process.env.SUPABASE_ANON_KEY,
        configId: process.env.SUPABASE_CONFIG_ID || 'barber_config'
    };
}

// Nenhuma leitura fica pendurada: sem sinal de quem chama, desiste neste prazo.
const CONFIG_TIMEOUT_MS = 5000;

async function loadRemoteConfig(signal = AbortSignal.timeout(CONFIG_TIMEOUT_MS)) {
    const { url, key, configId } = getSupabaseCredentials();

    if (!url || !key) {
        return { available: false, config: null };
    }

    const response = await fetch(
        `${url}/rest/v1/configuracoes?id=eq.${encodeURIComponent(configId)}&select=dados`,
        {
            headers: {
                apikey: key,
                Authorization: `Bearer ${key}`
            },
            signal
        }
    );

    if (!response.ok) {
        throw new Error(`Supabase respondeu com status ${response.status}.`);
    }

    const rows = await response.json();
    return {
        available: true,
        config: rows?.[0]?.dados || null
    };
}

// Rotas públicas: pedidos que furam o cache da CDN (query nova, Authorization) não viram uma
// leitura do banco cada. O prazo é curto para a imagem nova aparecer logo depois de salvar.
const SHARED_CONFIG_MS = 5000;
let shared = null;

function loadSharedConfig() {
    const { url, configId } = getSupabaseCredentials();
    const source = `${url}|${configId}`;
    if (!shared || shared.source !== source || Date.now() - shared.at >= SHARED_CONFIG_MS) {
        const entry = { source, at: Date.now(), result: loadRemoteConfig() };
        // Falha não fica guardada.
        entry.result.catch(() => {
            if (shared === entry) shared = null;
        });
        shared = entry;
    }
    return shared.result;
}

function resetSharedConfig() {
    shared = null;
}

// Versão opaca dos dados gravados. A ordem das chaves não conta, porque o jsonb a altera.
function configVersion(dados) {
    const canonical = JSON.stringify(dados || {}, (_key, value) => (
        value && typeof value === 'object' && !Array.isArray(value)
            ? Object.fromEntries(Object.keys(value).sort().map(name => [name, value[name]]))
            : value
    ));
    return crypto.createHash('sha256').update(canonical).digest('base64url').slice(0, 22);
}

// Grava só se a linha ainda for a que foi lida (`current`; null quando não existia).
// Devolve false quando outra gravação chegou antes.
async function writeRemoteConfig(dados, current, signal) {
    const { url, key, configId } = getSupabaseCredentials();
    const table = `${url}/rest/v1/configuracoes`;
    const options = {
        headers: {
            apikey: key,
            Authorization: `Bearer ${key}`,
            'Content-Type': 'application/json',
            Prefer: 'return=representation'
        },
        signal
    };

    let response;
    if (current) {
        const revision = current[REVISION_KEY];
        // Ausente ou nulo (edição manual no banco): "->>" devolve NULL nos dois casos.
        const condition = revision == null ? 'is.null' : `eq.${encodeURIComponent(revision)}`;
        const filter = `id=eq.${encodeURIComponent(configId)}&${encodeURIComponent(`dados->>${REVISION_KEY}`)}=${condition}`;
        response = await fetch(`${table}?${filter}&select=id`, { ...options, method: 'PATCH', body: JSON.stringify({ dados }) });
    } else {
        response = await fetch(`${table}?select=id`, {
            ...options,
            method: 'POST',
            body: JSON.stringify({ id: configId, dados })
        });
        if (response.status === 409) return false;
    }

    if (!response.ok) {
        const detail = await response.text();
        throw new Error(`Erro na gravação do Supabase (${response.status}): ${detail}`);
    }
    return (await response.json()).length > 0;
}

module.exports = {
    REVISION_KEY,
    configVersion,
    getSupabaseCredentials,
    loadRemoteConfig,
    loadSharedConfig,
    resetSharedConfig,
    writeRemoteConfig
};
