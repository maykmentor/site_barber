const { createAdminSession, isValidAdminPassword } = require('./_lib/admin-auth');
const { enforceRateLimit, rateLimit } = require('./_lib/rate-limit');

// 5 falhas em 15 minutos por IP.
const LOGIN_LIMIT = { scope: 'login', limit: 5, windowSeconds: 15 * 60 };

module.exports = async (req, res) => {
    res.setHeader('Cache-Control', 'no-store');
    res.setHeader('Access-Control-Allow-Methods', 'POST, OPTIONS');
    res.setHeader('Access-Control-Allow-Headers', 'Content-Type');

    if (req.method === 'OPTIONS') return res.status(200).end();
    if (req.method !== 'POST') {
        res.setHeader('Allow', 'POST, OPTIONS');
        return res.status(405).json({ success: false, error: 'Método não permitido.' });
    }

    let password;
    try {
        ({ password } = req.body || {});
    } catch (_error) {
        return res.status(400).json({ success: false, error: 'Requisição inválida.' });
    }

    // A tentativa é contada antes da conferência, senão pedidos em paralelo furariam o
    // limite. Se a senha estiver certa, ela é devolvida: só as falhas se acumulam.
    if (!await enforceRateLimit(req, res, LOGIN_LIMIT)) return undefined;
    if (!isValidAdminPassword(password)) {
        return res.status(403).json({ success: false, error: 'Credenciais inválidas.' });
    }
    await rateLimit(req, { ...LOGIN_LIMIT, cost: -1 });

    try {
        return res.status(200).json({
            success: true,
            token: createAdminSession(),
            expires_in: 8 * 60 * 60
        });
    } catch (error) {
        console.error('Erro ao criar sessão administrativa:', error);
        return res.status(500).json({ success: false, error: 'Não foi possível iniciar a sessão administrativa.' });
    }
};
