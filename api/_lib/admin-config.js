// GET /api/admin-config: configuração completa para o painel, sem a chave do Places.
// Chega pela função get-config (rota do vercel.json) para respeitar o limite de funções.
const { isAuthorizedAdminRequest } = require('./admin-auth');
const { hasSavedPlacesKey, toAdminConfig } = require('./public-config');
const { configVersion, loadRemoteConfig } = require('./supabase-config');

module.exports = async (req, res) => {
    res.setHeader('Cache-Control', 'no-store');
    res.setHeader('Access-Control-Allow-Headers', 'Authorization');

    if (req.method === 'OPTIONS') return res.status(200).end();
    if (req.method !== 'GET') {
        res.setHeader('Allow', 'GET, OPTIONS');
        return res.status(405).json({ success: false, error: 'Método não permitido.' });
    }
    if (!isAuthorizedAdminRequest(req)) {
        return res.status(401).json({ success: false, error: 'Sessão administrativa inválida ou expirada.' });
    }

    try {
        const { available, config } = await loadRemoteConfig(AbortSignal.timeout(8000));
        if (!available) {
            return res.status(500).json({ success: false, error: 'A integração do Supabase não está conectada ao projeto.' });
        }
        return res.status(200).json({
            success: true,
            config: toAdminConfig(config),
            has_places_key: hasSavedPlacesKey(config),
            // save-config exige esta versão para não apagar o que outra aba gravou depois.
            version: configVersion(config)
        });
    } catch (error) {
        console.error('Erro ao ler a configuração do painel:', error);
        return res.status(502).json({ success: false, error: 'Não foi possível carregar a configuração. Tente novamente.' });
    }
};
