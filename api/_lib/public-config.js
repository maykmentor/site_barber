// Visões da configuração salva no banco.
// toPublicConfig: o que qualquer visitante pode ver. toAdminConfig: o que o painel recebe.
const crypto = require('crypto');

const EMBEDDED_IMAGE_PATTERN = /^data:image\/(?:jpeg|png|webp);base64,/i;
const IMAGE_FIELDS = [
    ['general', 'logo_url'],
    ['general', 'logo_url_mobile'],
    ['hero', 'bg_image'],
    ['hero', 'bg_image_mobile']
];
const GALLERY_IMAGE_KEYS = ['img', 'img_mobile'];
const LEGACY_GALLERY_KEYS = [
    'gallery_mobile', 'gallery_titles', 'gallery_subtitles',
    'gallery_interno', 'gallery_interno_mobile', 'gallery_interno_titles', 'gallery_interno_subtitles',
    'gallery_externo', 'gallery_externo_mobile', 'gallery_externo_title', 'gallery_externo_subtitle',
    'gallery_clientes', 'gallery_clientes_mobile', 'gallery_clientes_titles', 'gallery_clientes_subtitles'
];

// Só sai do servidor o que está aqui. Seção pública nova precisa entrar na lista.
const PUBLIC_SECTIONS = [
    'general', 'colors', 'hero', 'about', 'services_section', 'services', 'gallery', 'team_section',
    'location', 'seo', 'robots', 'buttons', 'integrations'
];
const PUBLIC_INTEGRATIONS = ['gtm_id', 'places_id'];

function pick(source, keys) {
    return Object.fromEntries(keys.filter(key => source[key] !== undefined).map(key => [key, source[key]]));
}

function isPlainObject(value) {
    return Boolean(value) && typeof value === 'object' && !Array.isArray(value);
}

function isEmbeddedImage(value) {
    return typeof value === 'string' && EMBEDDED_IMAGE_PATTERN.test(value);
}

function imageHash(value) {
    return crypto.createHash('sha256').update(value).digest('hex').slice(0, 16);
}

function mediaUrl(ref, value) {
    return `/api/media?ref=${encodeURIComponent(ref)}&v=${imageHash(value)}`;
}

// Só reconhece o caminho relativo que toPublicConfig produz; outro domínio não é nosso.
function parseMediaReference(value) {
    if (typeof value !== 'string' || !/^\/?api\/media\?/.test(value)) return null;
    return new URL(value, 'http://local').searchParams.get('ref') || null;
}

function legacyGallery(config) {
    const items = [];
    const at = (list, index) => (Array.isArray(list) ? list[index] || '' : '');

    const addList = (images, category, mobile, titles, subtitles) => {
        if (!Array.isArray(images)) return;
        images.forEach((img, index) => {
            if (!img || typeof img !== 'string') return;
            items.push({
                id: `${category}-${index}`,
                category,
                img,
                img_mobile: at(mobile, index),
                title: at(titles, index),
                desc: at(subtitles, index)
            });
        });
    };

    addList(config.gallery, 'cortes', config.gallery_mobile, config.gallery_titles, config.gallery_subtitles);
    addList(config.gallery_interno, 'interno', config.gallery_interno_mobile, config.gallery_interno_titles,
        config.gallery_interno_subtitles);
    if (typeof config.gallery_externo === 'string' && config.gallery_externo) {
        items.push({
            id: 'externo-0',
            category: 'externo',
            img: config.gallery_externo,
            img_mobile: config.gallery_externo_mobile || '',
            title: config.gallery_externo_title || '',
            desc: config.gallery_externo_subtitle || ''
        });
    }
    addList(config.gallery_clientes, 'clientes', config.gallery_clientes_mobile, config.gallery_clientes_titles,
        config.gallery_clientes_subtitles);

    return items;
}

// Mantém os ids existentes e cria ids determinísticos quando faltam ou se repetem,
// para que /api/media encontre o mesmo item em requisições diferentes.
function withUniqueIds(items) {
    const used = new Set();
    return items.map((item, index) => {
        let id = typeof item.id === 'string' || typeof item.id === 'number' ? String(item.id) : '';
        if (!id || used.has(id)) {
            id = `item-${index}`;
            while (used.has(id)) id += '-x';
        }
        used.add(id);
        return { ...item, id };
    });
}

// Lista no formato novo, aceitando o formato antigo (arrays paralelos).
function normalizeGallery(config) {
    if (!isPlainObject(config)) return [];
    const modern = Array.isArray(config.gallery) && config.gallery.some(isPlainObject);
    const items = modern ? config.gallery.filter(isPlainObject) : legacyGallery(config);
    return withUniqueIds(items);
}

function hasGalleryData(config) {
    return config.gallery !== undefined || LEGACY_GALLERY_KEYS.some(key => config[key] !== undefined);
}

// Todos os campos que podem guardar imagem, com a referência estável de cada um.
// `holder[key]` permite trocar o valor no próprio objeto.
function listImageSlots(config) {
    const slots = [];
    if (!isPlainObject(config)) return slots;

    for (const [section, key] of IMAGE_FIELDS) {
        const holder = config[section];
        if (!isPlainObject(holder)) continue;
        slots.push({ ref: `${section}.${key}`, holder, key, value: holder[key] });
    }

    if (Array.isArray(config.gallery)) {
        for (const item of config.gallery) {
            if (!isPlainObject(item)) continue;
            for (const key of GALLERY_IMAGE_KEYS) {
                slots.push({ ref: `gallery.${item.id}.${key}`, holder: item, key, value: item[key] });
            }
        }
    }

    return slots;
}

function findImageByRef(config, ref) {
    if (!isPlainObject(config) || typeof ref !== 'string') return null;
    const view = { ...config, gallery: normalizeGallery(config) };
    const slot = listImageSlots(view).find(candidate => candidate.ref === ref);
    return slot && isEmbeddedImage(slot.value) ? slot.value : null;
}

function toPublicConfig(config) {
    if (!isPlainObject(config)) return null;
    const source = structuredClone(config);
    // A galeria no formato antigo é convertida antes: as chaves antigas ficam fora da lista.
    if (hasGalleryData(source)) source.gallery = normalizeGallery(source);

    const copy = pick(source, PUBLIC_SECTIONS);
    if (isPlainObject(copy.integrations)) copy.integrations = pick(copy.integrations, PUBLIC_INTEGRATIONS);
    else delete copy.integrations;

    for (const slot of listImageSlots(copy)) {
        if (isEmbeddedImage(slot.value)) slot.holder[slot.key] = mediaUrl(slot.ref, slot.value);
    }

    return copy;
}

function hasSavedPlacesKey(config) {
    return Boolean(String(config?.integrations?.places_key || '').trim());
}

function toAdminConfig(config) {
    if (!isPlainObject(config)) return null;
    const copy = structuredClone(config);
    // Controle interno da gravação; o painel usa `version`.
    delete copy._revision;
    if (isPlainObject(copy.integrations)) {
        delete copy.integrations.places_key;
        delete copy.integrations.places_key_clear;
        // Sobra de versões anteriores: o webhook de conversão saiu do projeto.
        delete copy.integrations.webhook_url;
    }
    return copy;
}

module.exports = {
    LEGACY_GALLERY_KEYS,
    findImageByRef,
    hasSavedPlacesKey,
    imageHash,
    isEmbeddedImage,
    isPlainObject,
    listImageSlots,
    mediaUrl,
    normalizeGallery,
    parseMediaReference,
    toAdminConfig,
    toPublicConfig
};
