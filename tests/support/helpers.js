// Apoio comum dos testes: resposta HTTP simulada, imagens fictícias geradas em código
// e restauração de ambiente. Nada aqui usa dado real.
const crypto = require('crypto');
const zlib = require('zlib');
const jpeg = require('jpeg-js');

function createResponse() {
    return {
        headers: {},
        statusCode: null,
        body: undefined,
        setHeader(name, value) {
            this.headers[name.toLowerCase()] = value;
        },
        getHeader(name) {
            return this.headers[name.toLowerCase()];
        },
        status(code) {
            this.statusCode = code;
            return this;
        },
        json(value) {
            this.body = value;
            return this;
        },
        end(value) {
            this.body = value;
            return this;
        }
    };
}

function sha256Hex(value) {
    return crypto.createHash('sha256').update(value).digest('hex');
}

const CRC_TABLE = Array.from({ length: 256 }, (_unused, index) => {
    let value = index;
    for (let bit = 0; bit < 8; bit += 1) value = value & 1 ? 0xedb88320 ^ (value >>> 1) : value >>> 1;
    return value >>> 0;
});

function crc32(buffer) {
    let crc = 0xffffffff;
    for (const byte of buffer) crc = CRC_TABLE[(crc ^ byte) & 0xff] ^ (crc >>> 8);
    return (crc ^ 0xffffffff) >>> 0;
}

function pngChunk(type, data) {
    const length = Buffer.alloc(4);
    length.writeUInt32BE(data.length);
    const body = Buffer.concat([Buffer.from(type, 'ascii'), data]);
    const checksum = Buffer.alloc(4);
    checksum.writeUInt32BE(crc32(body));
    return Buffer.concat([length, body, checksum]);
}

// PNG sólido e válido (RGB), para testes de imagem sem arquivos externos.
function createPngBuffer(width = 8, height = 8, color = [255, 197, 98]) {
    const header = Buffer.alloc(13);
    header.writeUInt32BE(width, 0);
    header.writeUInt32BE(height, 4);
    header[8] = 8;
    header[9] = 2;
    const row = Buffer.concat([Buffer.from([0]), Buffer.from(Array.from({ length: width }, () => color).flat())]);
    const pixels = Buffer.concat(Array.from({ length: height }, () => row));
    return Buffer.concat([
        Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
        pngChunk('IHDR', header),
        pngChunk('IDAT', zlib.deflateSync(pixels)),
        pngChunk('IEND', Buffer.alloc(0))
    ]);
}

function createJpegBuffer(width = 8, height = 8) {
    const pixels = Buffer.alloc(width * height * 4, 200);
    return Buffer.from(jpeg.encode({ data: pixels, width, height }, 70).data);
}

// WebP com perdas de 1 × 1, o menor arquivo válido.
function createWebpBuffer() {
    return Buffer.from('UklGRiIAAABXRUJQVlA4IBYAAAAwAQCdASoBAAEADsD+JaQAA3AAAAAA', 'base64');
}

// PNG válido com exatamente `size` bytes, preenchido por um bloco auxiliar antes do IEND.
function createPngOfSize(size) {
    const base = createPngBuffer();
    const end = base.length - 12;
    const padding = pngChunk('paDd', Buffer.alloc(size - base.length - 12));
    return Buffer.concat([base.subarray(0, end), padding, base.subarray(end)]);
}

function dataUrl(mime, buffer) {
    return `data:${mime};base64,${buffer.toString('base64')}`;
}

module.exports = {
    createJpegBuffer,
    createPngBuffer,
    createPngOfSize,
    createResponse,
    createWebpBuffer,
    dataUrl,
    sha256Hex
};
