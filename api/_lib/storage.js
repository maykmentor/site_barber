// Supabase Storage: cabeçalhos e bucket público com as restrições esperadas.
function storageHeaders(serviceRoleKey, extra = {}) {
    return {
        apikey: serviceRoleKey,
        Authorization: `Bearer ${serviceRoleKey}`,
        ...extra
    };
}

// Cria o bucket se faltar e corrige visibilidade, limite e tipos se divergirem.
async function ensurePublicBucket(supabaseUrl, serviceRoleKey, { bucket, maxBytes, mimeTypes, label, signal }) {
    const bucketUrl = `${supabaseUrl}/storage/v1/bucket/${bucket}`;
    const settings = { public: true, file_size_limit: maxBytes, allowed_mime_types: mimeTypes };
    const request = (url, options = {}) => fetch(url, signal ? { ...options, signal } : options);
    const response = await request(bucketUrl, { headers: storageHeaders(serviceRoleKey) });

    let errorPayload = null;
    if (!response.ok && response.status !== 404) {
        try {
            errorPayload = await response.json();
        } catch (_error) {
            errorPayload = null;
        }
    }

    const bucketNotFound = response.status === 404
        || errorPayload?.code === 'NoSuchBucket'
        || Number(errorPayload?.statusCode) === 404;

    if (bucketNotFound) {
        const createResponse = await request(`${supabaseUrl}/storage/v1/bucket`, {
            method: 'POST',
            headers: storageHeaders(serviceRoleKey, { 'Content-Type': 'application/json' }),
            body: JSON.stringify({ id: bucket, name: bucket, ...settings })
        });
        if (!createResponse.ok && createResponse.status !== 409) {
            throw new Error(`Não foi possível criar o bucket ${label} (${createResponse.status}).`);
        }
        return;
    }

    if (!response.ok) {
        const errorCode = typeof errorPayload?.code === 'string' ? `: ${errorPayload.code}` : '';
        throw new Error(`Não foi possível consultar o bucket ${label} (${response.status}${errorCode}).`);
    }

    const current = await response.json();
    const allowedTypes = Array.isArray(current.allowed_mime_types) ? current.allowed_mime_types : [];
    const needsUpdate = current.public !== true
        || Number(current.file_size_limit) !== maxBytes
        || !mimeTypes.every(type => allowedTypes.includes(type));
    if (needsUpdate) {
        const updateResponse = await request(bucketUrl, {
            method: 'PUT',
            headers: storageHeaders(serviceRoleKey, { 'Content-Type': 'application/json' }),
            body: JSON.stringify(settings)
        });
        if (!updateResponse.ok) {
            throw new Error(`Não foi possível tornar o bucket ${label} público (${updateResponse.status}).`);
        }
    }
}

module.exports = { ensurePublicBucket, storageHeaders };
