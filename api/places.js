// GET /api/places: avaliações do Google para o site, com a chave só no servidor.
// POST: teste do painel, com sessão.
const { isAuthorizedAdminRequest } = require('./_lib/admin-auth');
const { enforceRateLimit } = require('./_lib/rate-limit');
const { readBody } = require('./_lib/request');
const { loadRemoteConfig } = require('./_lib/supabase-config');

const PLACES_LIMIT = { scope: 'places', limit: 30, windowSeconds: 10 * 60 };
const PUBLIC_CACHE = 'public, max-age=0, s-maxage=3600';
const EMPTY_CACHE = 'public, max-age=0, s-maxage=60';

// Só o que o site mostra; o link e a foto do autor são exigência do Google.
function pickReview(review) {
    const text = value => (typeof value === 'string' ? value : '');
    const link = value => (/^https?:\/\//i.test(text(value)) ? value : '');
    return {
        author_url: link(review?.author_url),
        author_name: text(review?.author_name),
        profile_photo_url: link(review?.profile_photo_url),
        rating: Number(review?.rating) || 0,
        relative_time_description: text(review?.relative_time_description),
        text: text(review?.text)
    };
}

// O status vem de fora: só passa o que tem cara de código do Google. O texto de erro nunca passa.
const googleStatus = value => (typeof value === 'string' && /^[A-Z_]{1,40}$/.test(value) ? value : 'UNKNOWN_ERROR');

function describeGoogleError(data) {
    if (data.status === 'REQUEST_DENIED') {
        return 'Chave de API negada pelo Google. Confira se a Places API está ativada no projeto do Google Cloud e se as restrições da chave estão corretas.';
    }
    if (data.status === 'INVALID_REQUEST') return 'Requisição inválida. Confira o Place ID informado.';
    if (data.status === 'OVER_QUERY_LIMIT') return 'Limite de cota excedido ou faturamento inativo no Google Cloud.';
    if (data.status === 'NOT_FOUND') return 'Estabelecimento não encontrado. Confira o Place ID.';
    return `Falha do Google Places (${googleStatus(data.status)}).`;
}

async function fetchPlaceDetails(placeId, apiKey) {
    const params = new URLSearchParams({
        place_id: placeId,
        fields: 'name,rating,user_ratings_total,reviews',
        reviews_sort: 'newest',
        language: 'pt-BR',
        key: apiKey
    });
    const response = await fetch(`https://maps.googleapis.com/maps/api/place/details/json?${params}`, {
        signal: AbortSignal.timeout(8000)
    });
    const data = await response.json();
    if (data.status !== 'OK') return { ok: false, status: googleStatus(data.status), message: describeGoogleError(data) };

    const result = data.result || {};
    return {
        ok: true,
        body: {
            success: true,
            name: result.name || '',
            rating: result.rating || 0,
            user_ratings_total: result.user_ratings_total || 0,
            reviews: (Array.isArray(result.reviews) ? result.reviews : []).map(pickReview)
        }
    };
}

async function loadIntegrations() {
    const { config } = await loadRemoteConfig();
    return config?.integrations || {};
}

const serverKey = integrations => String(process.env.GOOGLE_PLACES_API_KEY || integrations.places_key || '').trim();

async function handlePublic(req, res) {
    // Parâmetros criariam uma cópia de cache por endereço e uma cobrança no Google a cada uma.
    if (Object.keys(req.query || {}).length > 0) {
        return res.status(400).json({ success: false, error: 'Este endereço não aceita parâmetros.' });
    }
    if (!await enforceRateLimit(req, res, PLACES_LIMIT)) return undefined;

    try {
        const integrations = await loadIntegrations();
        const placeId = String(integrations.places_id || '').trim();
        const apiKey = serverKey(integrations);
        if (!placeId || !apiKey) {
            res.setHeader('Cache-Control', EMPTY_CACHE);
            return res.status(200).json({ success: false, reviews: [] });
        }

        const result = await fetchPlaceDetails(placeId, apiKey);
        if (!result.ok) {
            console.warn('Google Places recusou a consulta:', result.status);
            return res.status(502).json({ success: false, error: 'Não foi possível carregar as avaliações.', reviews: [] });
        }
        res.setHeader('Cache-Control', PUBLIC_CACHE);
        return res.status(200).json(result.body);
    } catch (error) {
        console.error('Erro ao consultar avaliações:', error.message);
        return res.status(502).json({ success: false, error: 'Não foi possível carregar as avaliações.', reviews: [] });
    }
}

async function handleAdminTest(req, res) {
    if (!isAuthorizedAdminRequest(req)) {
        return res.status(401).json({ success: false, error: 'Sessão administrativa inválida ou expirada.' });
    }
    if (!await enforceRateLimit(req, res, PLACES_LIMIT)) return undefined;

    const body = readBody(req) || {};
    const placeId = String(body.placeId || '').trim();
    if (!placeId) {
        return res.status(400).json({ success: false, error: 'Informe o Google Place ID do estabelecimento.' });
    }

    try {
        const apiKey = String(body.apiKey || '').trim() || serverKey(await loadIntegrations());
        if (!apiKey) {
            return res.status(400).json({ success: false, error: 'Google Places API Key não configurada no servidor.' });
        }

        const result = await fetchPlaceDetails(placeId, apiKey);
        if (!result.ok) {
            return res.status(400).json({ success: false, error: result.message, status: result.status });
        }
        return res.status(200).json(result.body);
    } catch (error) {
        console.error('Erro ao testar o Google Places:', error.message);
        return res.status(502).json({ success: false, error: 'Não foi possível consultar o Google. Tente novamente.' });
    }
}

module.exports = async (req, res) => {
    res.setHeader('Cache-Control', 'no-store');

    if (req.method === 'OPTIONS') return res.status(200).end();
    if (req.method === 'GET' || req.method === 'HEAD') return handlePublic(req, res);
    if (req.method === 'POST') return handleAdminTest(req, res);

    res.setHeader('Allow', 'GET, HEAD, POST, OPTIONS');
    return res.status(405).json({ success: false, error: 'Método não permitido.' });
};
