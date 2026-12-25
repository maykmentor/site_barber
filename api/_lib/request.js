// Na Vercel, req.body é interpretado quando é lido e lança erro se o JSON for inválido.
function readBody(req) {
    try {
        const body = req.body;
        if (typeof body === 'string') return JSON.parse(body);
        if (Buffer.isBuffer(body)) return JSON.parse(body.toString('utf8'));
        return body;
    } catch (_error) {
        return null;
    }
}

module.exports = { readBody };
