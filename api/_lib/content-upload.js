// POST /api/upload-image: imagem do painel para o bucket site-media.
// Chega pela função upload-social-image (rota do vercel.json) por causa do limite de funções.
const { isAuthorizedAdminRequest } = require('./admin-auth');
const { readBody } = require('./request');
const { decodeDataImage, ensureSiteMediaBucket, readImageSize, uploadSiteImage } = require('./site-media');

const MAX_UPLOAD_BYTES = 1500 * 1024;

module.exports = async (req, res) => {
    res.setHeader('Access-Control-Allow-Methods', 'POST, OPTIONS');
    res.setHeader('Access-Control-Allow-Headers', 'Content-Type, Authorization');
    res.setHeader('Cache-Control', 'no-store');

    if (req.method === 'OPTIONS') return res.status(200).end();
    if (req.method !== 'POST') {
        res.setHeader('Allow', 'POST, OPTIONS');
        return res.status(405).json({ success: false, error: 'Método não permitido.' });
    }
    if (!isAuthorizedAdminRequest(req)) {
        return res.status(401).json({ success: false, error: 'Sessão administrativa inválida ou expirada.' });
    }

    const supabaseUrl = process.env.SUPABASE_URL;
    const serviceRoleKey = process.env.SUPABASE_SERVICE_ROLE_KEY;
    const configId = process.env.SUPABASE_CONFIG_ID || 'barber_config';
    if (!supabaseUrl || !serviceRoleKey) {
        return res.status(500).json({ success: false, error: 'Supabase Storage não configurado no servidor.' });
    }

    const image = decodeDataImage(readBody(req)?.image);
    if (!image) {
        return res.status(400).json({ success: false, error: 'Envie uma imagem JPEG, PNG ou WebP.' });
    }
    if (image.buffer.length > MAX_UPLOAD_BYTES) {
        return res.status(413).json({ success: false, error: 'A imagem excede 1,5 MB.' });
    }
    if (!image.type || image.type !== image.declaredType || !readImageSize(image.buffer, image.type)) {
        return res.status(400).json({ success: false, error: 'O arquivo não é uma imagem JPEG, PNG ou WebP válida.' });
    }

    try {
        const signal = AbortSignal.timeout(8000);
        await ensureSiteMediaBucket(supabaseUrl, serviceRoleKey, signal);
        const url = await uploadSiteImage(image, { supabaseUrl, serviceRoleKey, configId, signal });
        return res.status(200).json({ success: true, url });
    } catch (error) {
        console.error('Erro ao enviar imagem:', error.message);
        return res.status(502).json({ success: false, error: 'Não foi possível enviar a imagem. Tente novamente.' });
    }
};
