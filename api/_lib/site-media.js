// Imagens do site: arquivo conferido e envio ao bucket público site-media.
const crypto = require('crypto');
const { isEmbeddedImage, listImageSlots } = require('./public-config');
const { getSocialImageDirectory } = require('./social-image-storage');
const { ensurePublicBucket, storageHeaders } = require('./storage');

const SITE_MEDIA_BUCKET = 'site-media';
const IMAGE_EXTENSIONS = { 'image/jpeg': 'jpg', 'image/png': 'png', 'image/webp': 'webp' };
// Cobre fotos antigas salvas no banco; o envio direto pelo painel é limitado a 1,5 MB.
const BUCKET_MAX_BYTES = 5 * 1024 * 1024;
const PNG_SIGNATURE = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);
const PARALLEL_UPLOADS = 4;
// Marcadores do JPEG que trazem as dimensões.
const JPEG_SOF = new Set([0xc0, 0xc1, 0xc2, 0xc3, 0xc5, 0xc6, 0xc7, 0xc9, 0xca, 0xcb, 0xcd, 0xce, 0xcf]);
const JPEG_END = Buffer.from([0xff, 0xd9]);

function readPngSize(buffer) {
    let offset = PNG_SIGNATURE.length;
    let size = null;
    let hasData = false;
    while (offset + 12 <= buffer.length) {
        const length = buffer.readUInt32BE(offset);
        const type = buffer.toString('latin1', offset + 4, offset + 8);
        const next = offset + 12 + length;
        if (next > buffer.length) return null;
        if (!size) {
            if (type !== 'IHDR' || length !== 13) return null;
            size = { width: buffer.readUInt32BE(offset + 8), height: buffer.readUInt32BE(offset + 12) };
        }
        if (type === 'IDAT') hasData = true;
        if (type === 'IEND') return hasData ? size : null;
        offset = next;
    }
    return null;
}

function readJpegSize(buffer) {
    let offset = 2;
    let size = null;
    while (offset + 4 <= buffer.length) {
        const marker = buffer[offset + 1];
        if (buffer[offset] !== 0xff || marker === 0xff) {
            offset += 1;
        } else if (marker === 0x01 || (marker >= 0xd0 && marker <= 0xd8)) {
            offset += 2;
        } else {
            const next = offset + 2 + buffer.readUInt16BE(offset + 2);
            if (marker === 0xd9 || next < offset + 4 || next > buffer.length) return null;
            if (JPEG_SOF.has(marker) && next >= offset + 9) {
                size = { height: buffer.readUInt16BE(offset + 5), width: buffer.readUInt16BE(offset + 7) };
            }
            // Depois do SOS vêm os pixels; o marcador de fim precisa aparecer.
            if (marker === 0xda) return buffer.indexOf(JPEG_END, next) === -1 ? null : size;
            offset = next;
        }
    }
    return null;
}

function readWebpSize(buffer) {
    if (buffer.length < 20) return null;
    const end = buffer.readUInt32LE(4) + 8;
    if (end > buffer.length + 1) return null;
    let offset = 12;
    let canvas = null;
    let frame = null;
    while (offset + 8 <= Math.min(end, buffer.length)) {
        const type = buffer.toString('latin1', offset, offset + 4);
        const length = buffer.readUInt32LE(offset + 4);
        const data = offset + 8;
        if (data + length > buffer.length) return null;
        if (type === 'VP8X' && length >= 10) {
            canvas = { width: buffer.readUIntLE(data + 4, 3) + 1, height: buffer.readUIntLE(data + 7, 3) + 1 };
        } else if (type === 'VP8 ' && length >= 10 && buffer.readUIntBE(data + 3, 3) === 0x9d012a) {
            frame = { width: buffer.readUInt16LE(data + 6) & 0x3fff, height: buffer.readUInt16LE(data + 8) & 0x3fff };
        } else if (type === 'VP8L' && length >= 5 && buffer[data] === 0x2f) {
            const bits = buffer.readUInt32LE(data + 1);
            frame = { width: (bits & 0x3fff) + 1, height: ((bits >>> 14) & 0x3fff) + 1 };
        } else if (type === 'ANMF') {
            frame = canvas;
        }
        offset = data + length + (length % 2);
    }
    return frame && (canvas || frame);
}

const SIZE_READERS = { 'image/jpeg': readJpegSize, 'image/png': readPngSize, 'image/webp': readWebpSize };

// Largura e altura lidas da estrutura do arquivo, ou null quando ela está incompleta. Só a
// assinatura deixaria passar um HTML que começa como uma imagem.
function readImageSize(buffer, type) {
    const size = SIZE_READERS[type]?.(buffer);
    return size && size.width > 0 && size.height > 0 ? size : null;
}

function detectImageType(buffer) {
    if (!Buffer.isBuffer(buffer) || buffer.length < 12) return null;
    if (buffer[0] === 0xff && buffer[1] === 0xd8 && buffer[2] === 0xff) return 'image/jpeg';
    if (buffer.subarray(0, PNG_SIGNATURE.length).equals(PNG_SIGNATURE)) return 'image/png';
    if (buffer.toString('latin1', 0, 4) === 'RIFF' && buffer.toString('latin1', 8, 12) === 'WEBP') return 'image/webp';
    return null;
}

// data:image/...;base64,... → { declaredType, type (pela assinatura), buffer } ou null.
function decodeDataImage(value) {
    if (typeof value !== 'string') return null;
    const header = /^data:(image\/(?:jpeg|png|webp));base64,/i.exec(value);
    if (!header) return null;
    const base64 = value.slice(header[0].length).replace(/\s+/g, '');
    if (!base64 || !/^[A-Za-z0-9+/]+={0,2}$/.test(base64)) return null;
    const buffer = Buffer.from(base64, 'base64');
    return { declaredType: header[1].toLowerCase(), type: detectImageType(buffer), buffer };
}

function ensureSiteMediaBucket(supabaseUrl, serviceRoleKey, signal) {
    return ensurePublicBucket(supabaseUrl, serviceRoleKey, {
        bucket: SITE_MEDIA_BUCKET,
        maxBytes: BUCKET_MAX_BYTES,
        mimeTypes: Object.keys(IMAGE_EXTENSIONS),
        label: 'de imagens',
        signal
    });
}

// O nome vem do conteúdo: reenviar a mesma imagem não duplica nem confunde o cache.
async function uploadSiteImage({ buffer, type }, { supabaseUrl, serviceRoleKey, configId, signal }) {
    const hash = crypto.createHash('sha256').update(buffer).digest('hex').slice(0, 32);
    const objectPath = `${getSocialImageDirectory(configId)}/${hash}.${IMAGE_EXTENSIONS[type]}`;
    const response = await fetch(`${supabaseUrl}/storage/v1/object/${SITE_MEDIA_BUCKET}/${objectPath}`, {
        method: 'POST',
        headers: storageHeaders(serviceRoleKey, {
            'Content-Type': type,
            'cache-control': 'max-age=31536000',
            'x-upsert': 'true'
        }),
        body: buffer,
        ...(signal ? { signal } : {})
    });
    if (!response.ok) {
        throw new Error(`Falha no upload para o Supabase Storage (${response.status}).`);
    }
    return `${supabaseUrl}/storage/v1/object/public/${SITE_MEDIA_BUCKET}/${objectPath}`;
}

// Troca cada imagem embutida pela URL no bucket. O que falhar continua embutido.
async function replaceEmbeddedImages(config, { supabaseUrl, serviceRoleKey, configId, timeoutMs = 8000 }) {
    const pending = new Map();
    for (const slot of listImageSlots(config)) {
        if (!isEmbeddedImage(slot.value)) continue;
        if (!pending.has(slot.value)) pending.set(slot.value, []);
        pending.get(slot.value).push(slot);
    }
    if (!pending.size || !serviceRoleKey) return;

    try {
        await ensureSiteMediaBucket(supabaseUrl, serviceRoleKey, AbortSignal.timeout(timeoutMs));
    } catch (error) {
        console.error('Imagens mantidas no banco, bucket indisponível:', error.message);
        return;
    }

    const queue = [...pending];
    const worker = async () => {
        while (queue.length) {
            const [value, slots] = queue.shift();
            const image = decodeDataImage(value);
            if (!image?.type || !readImageSize(image.buffer, image.type)) continue;
            try {
                const url = await uploadSiteImage(image, {
                    supabaseUrl,
                    serviceRoleKey,
                    configId,
                    signal: AbortSignal.timeout(timeoutMs)
                });
                for (const slot of slots) slot.holder[slot.key] = url;
            } catch (error) {
                console.error('Imagem mantida no banco, envio falhou:', error.message);
            }
        }
    };
    await Promise.all(Array.from({ length: PARALLEL_UPLOADS }, worker));
}

module.exports = {
    SITE_MEDIA_BUCKET,
    decodeDataImage,
    detectImageType,
    ensureSiteMediaBucket,
    readImageSize,
    replaceEmbeddedImages,
    uploadSiteImage
};
