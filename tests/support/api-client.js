// Chamadas HTTP contra o servidor local, como o navegador faria, e injeção de falhas.
async function callApi(server, route, { method = 'GET', body, token, headers = {} } = {}) {
    const requestHeaders = { ...headers };
    if (token) requestHeaders.authorization = `Bearer ${token}`;
    if (body !== undefined && !requestHeaders['content-type']) requestHeaders['content-type'] = 'application/json';

    const response = await fetch(`${server.url}${route}`, {
        method,
        headers: requestHeaders,
        body: body === undefined || typeof body === 'string' ? body : JSON.stringify(body),
        redirect: 'manual'
    });
    const text = await response.text();
    let data = null;
    try {
        data = JSON.parse(text);
    } catch (_error) {
        // Respostas que não são JSON (404, imagens) ficam só em `text`.
    }
    return { status: response.status, headers: response.headers, data, text };
}

async function loginAsAdmin(server, password = server.password) {
    const response = await callApi(server, '/api/admin-login', {
        method: 'POST',
        body: { password },
        headers: { 'x-forwarded-for': '198.51.100.250' }
    });
    if (!response.data?.token) throw new Error(`Login de teste falhou: ${response.status}`);
    return response.data.token;
}

// `handler` devolve uma Response para simular falha, ou nada para seguir o fluxo normal.
// Devolve a função que desfaz a interceptação.
function interceptFetch(handler) {
    const current = global.fetch;
    global.fetch = async (input, init) => (await handler(String(input), init || {})) || current(input, init);
    return () => {
        global.fetch = current;
    };
}

module.exports = { callApi, interceptFetch, loginAsAdmin };
