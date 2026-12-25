// GET /api/media?ref&v: entrega as imagens que ainda estão embutidas no banco.
const { findImageByRef, imageHash } = require('./_lib/public-config');
const { decodeDataImage } = require('./_lib/site-media');
const { loadSharedConfig } = require('./_lib/supabase-config');

const IMMUTABLE_CACHE = 'public, max-age=31536000, s-maxage=31536000, immutable';
const SHORT_CACHE = 'public, max-age=0, s-maxage=60';
// Só os campos que guardam imagem (ver listImageSlots): o resto nem chega ao banco.
const IMAGE_REF = /^(?:(?:general\.logo_url|hero\.bg_image)(?:_mobile)?|gallery\.[^\u0000-\u001f\u007f]{1,200}\.img(?:_mobile)?)$/;

function queryValue(req, name) {
    const value = req.query?.[name] ?? new URL(req.url || '/', 'http://local').searchParams.get(name);
    return typeof value === 'string' ? value : '';
}

function fail(res, status, message, cache = 'no-store') {
    res.setHeader('Cache-Control', cache);
    return res.status(status).json({ success: false, error: message });
}

// O 404 fica um minuto na CDN: repetir o mesmo endereço não volta à função.
const notFound = res => fail(res, 404, 'Imagem não encontrada.', SHORT_CACHE);

module.exports = async (req, res) => {
    res.setHeader('X-Content-Type-Options', 'nosniff');
    if (req.method !== 'GET' && req.method !== 'HEAD') {
        res.setHeader('Allow', 'GET, HEAD');
        return fail(res, 405, 'Método não permitido.');
    }

    const ref = queryValue(req, 'ref');
    if (!IMAGE_REF.test(ref)) return notFound(res);

    let config;
    try {
        ({ config } = await loadSharedConfig());
    } catch (error) {
        console.error('Erro ao ler imagem:', error.message);
        return fail(res, 503, 'Imagem indisponível no momento.');
    }

    const value = findImageByRef(config, ref);
    const image = value && decodeDataImage(value);
    if (!image?.type) return notFound(res);

    res.setHeader('Content-Type', image.type);
    res.setHeader('Content-Length', image.buffer.length);
    res.setHeader('Cache-Control', queryValue(req, 'v') === imageHash(value) ? IMMUTABLE_CACHE : SHORT_CACHE);
    res.status(200);
    return req.method === 'HEAD' ? res.end() : res.end(image.buffer);
};
