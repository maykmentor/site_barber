// GET /api/get-config: configuração pública, sem segredos, com cache curto na CDN.
// GET /api/admin-config chega aqui pela rota do vercel.json (view=admin).
const adminConfig = require('./_lib/admin-config');
const { toPublicConfig } = require('./_lib/public-config');
const { loadSharedConfig } = require('./_lib/supabase-config');

function isAdminView(req) {
    return req.query?.view === 'admin' || /^\/api\/admin-config\/?(?:\?|$)/.test(req.url || '');
}

module.exports = async (req, res) => {
    if (isAdminView(req)) return adminConfig(req, res);

    res.setHeader('Access-Control-Allow-Origin', '*');
    res.setHeader('Access-Control-Allow-Methods', 'GET');
    res.setHeader('Access-Control-Allow-Headers', 'Content-Type');

    if (req.method === 'OPTIONS') return res.status(200).end();
    if (req.method !== 'GET' && req.method !== 'HEAD') {
        res.setHeader('Allow', 'GET, HEAD, OPTIONS');
        return res.status(405).json({ success: false, error: 'Método não permitido.' });
    }

    res.setHeader('Cache-Control', 'no-store');
    try {
        const { available, config } = await loadSharedConfig();
        if (!available) {
            return res.status(200).json({
                success: false,
                error: 'A integração do Supabase não está conectada ao projeto no painel da Vercel. Usando configurações locais padrão.',
                config: null
            });
        }

        res.setHeader('Cache-Control', 'public, max-age=0, s-maxage=60');
        if (!config) {
            return res.status(200).json({ success: true, config: null, info: 'Nenhuma configuração encontrada no Supabase.' });
        }
        return res.status(200).json({ success: true, config: toPublicConfig(config) });
    } catch (error) {
        console.error('Erro ao ler dados do Supabase:', error);
        return res.status(500).json({ success: false, error: 'Falha na sincronização remota.' });
    }
};
