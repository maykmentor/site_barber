// api/save-config.js
const crypto = require('crypto');
const { inspectRobotsText } = require('./_lib/robots');
const { isAuthorizedAdminRequest } = require('./_lib/admin-auth');
const { inspectCustomScripts } = require('./_lib/custom-scripts');
const {
    LEGACY_GALLERY_KEYS,
    hasSavedPlacesKey,
    isPlainObject,
    listImageSlots,
    normalizeGallery,
    parseMediaReference,
    toAdminConfig
} = require('./_lib/public-config');
const { readBody } = require('./_lib/request');
const { replaceEmbeddedImages } = require('./_lib/site-media');
const {
    REVISION_KEY,
    configVersion,
    getSupabaseCredentials,
    writeRemoteConfig
} = require('./_lib/supabase-config');

const SECTION_KEYS = ['general', 'colors', 'hero', 'about', 'services_section', 'team_section', 'location', 'seo',
    'robots', 'integrations', 'buttons'];
const LIST_KEYS = ['services', 'gallery', 'custom_scripts'];
const GALLERY_CATEGORIES = ['cortes', 'clientes', 'interno', 'externo', 'equipe'];
const COLOR = /^#[0-9a-f]{6}$/i;
const CONFLICT_ERROR = 'Outra pessoa ou aba salvou depois que você abriu o painel. Nada foi gravado. Recarregue para continuar.';

// Uma seção com o tipo errado derruba a página e o painel: só entra o formato que eles leem.
function inspectConfigShape(config) {
    const errors = [];
    const has = key => Object.prototype.hasOwnProperty.call(config, key);

    for (const key of SECTION_KEYS) {
        if (has(key) && !isPlainObject(config[key])) errors.push(`A seção "${key}" está em um formato inválido.`);
    }
    for (const key of LIST_KEYS) {
        if (has(key) && !Array.isArray(config[key])) errors.push(`A lista "${key}" está em um formato inválido.`);
    }
    if (isPlainObject(config.colors)
        && !Object.values(config.colors).every(color => typeof color === 'string' && COLOR.test(color))) {
        errors.push('Cada cor precisa estar no formato #rrggbb.');
    }
    if (Array.isArray(config.services) && !config.services.every(isPlainObject)) {
        errors.push('Há um serviço em formato inválido.');
    }
    if (Array.isArray(config.gallery) && !config.gallery.every(item => isPlainObject(item)
        && typeof item.id === 'string' && item.id && GALLERY_CATEGORIES.includes(item.category))) {
        errors.push('Há uma foto sem identificação ou sem categoria válida na galeria.');
    }

    return errors;
}

// O jsonb do Postgres recusa o caractere nulo e meio par substituto (emoji cortado ao meio).
// Sem esta checagem o painel recebe "tente novamente", e repetir nunca resolve.
function findUnstorableText(value, path = '') {
    if (typeof value === 'string') {
        if (value.includes('\0')) return { path, problem: 'um caractere nulo' };
        return value.isWellFormed() ? null : { path, problem: 'um emoji ou símbolo cortado ao meio' };
    }
    if (!value || typeof value !== 'object') return null;

    for (const [key, item] of Object.entries(value)) {
        // Se o problema está no nome do campo, aponta quem o contém.
        const found = findUnstorableText(key, path) || findUnstorableText(item, path ? `${path}.${key}` : key);
        if (found) return found;
    }
    return null;
}

// Chave ausente mantém o valor salvo. A chave do Places também é mantida quando vem vazia,
// porque o painel não a recebe de volta; para apagar, places_key_clear.
// O webhook de conversão saiu do projeto: não é aceito nem continua gravado.
function mergeIntegrations(current, submitted, clearRequested) {
    const saved = isPlainObject(current) ? current : {};
    const sent = isPlainObject(submitted) ? submitted : {};
    const merged = { ...saved, ...sent };
    const newKey = String(sent.places_key || '').trim();
    delete merged.places_key_clear;
    delete merged.webhook_url;

    if (newKey) merged.places_key = newKey;
    else if (clearRequested || sent.places_key_clear === true) delete merged.places_key;
    else if (saved.places_key !== undefined) merged.places_key = saved.places_key;
    else delete merged.places_key;

    return merged;
}

// Campos ausentes no envio continuam como estão no banco.
function mergeStoredConfig(currentConfig, submittedConfig, normalizedRobotsText, flags = {}) {
    const suppliedSeo = submittedConfig.seo && typeof submittedConfig.seo === 'object' ? submittedConfig.seo : {};
    const suppliedRobots = submittedConfig.robots && typeof submittedConfig.robots === 'object' ? submittedConfig.robots : {};
    const mergedSeo = {
        ...(currentConfig.seo || {}),
        ...suppliedSeo
    };
    const mergedRobots = {
        ...(currentConfig.robots || {}),
        ...suppliedRobots
    };

    if (flags.hasModernRobots || flags.hasLegacyRobots) {
        mergedRobots.txt = normalizedRobotsText;
    }
    if (flags.hasModernRobots) {
        delete mergedSeo.robots_txt;
    } else if (flags.hasLegacyRobots) {
        mergedSeo.robots_txt = normalizedRobotsText;
    }

    const merged = {
        ...currentConfig,
        ...submittedConfig,
        seo: mergedSeo,
        robots: mergedRobots
    };

    if (isPlainObject(currentConfig.integrations) || isPlainObject(submittedConfig.integrations)) {
        merged.integrations = mergeIntegrations(
            currentConfig.integrations,
            submittedConfig.integrations,
            submittedConfig.places_key_clear === true
        );
    }
    delete merged.places_key_clear;

    // Galeria no formato novo aposenta as listas antigas; senão fotos apagadas voltariam.
    const { gallery } = submittedConfig;
    if (Array.isArray(gallery) && !gallery.some(item => typeof item === 'string')) {
        for (const key of LEGACY_GALLERY_KEYS) delete merged[key];
    }

    return merged;
}

// /api/media é só a forma pública de uma imagem salva: troca de volta antes de gravar.
function restoreMediaReferences(config, currentConfig) {
    const view = { ...currentConfig, gallery: normalizeGallery(currentConfig) };
    const saved = new Map(listImageSlots(view).map(slot => [slot.ref, slot.value]));

    for (const slot of listImageSlots(config)) {
        const ref = parseMediaReference(slot.value);
        if (!ref) continue;
        const previous = saved.get(ref);
        if (typeof previous !== 'string' || !previous || parseMediaReference(previous)) return false;
        slot.holder[slot.key] = previous;
    }
    return true;
}

module.exports = async (req, res) => {
    // Adiciona cabeçalhos de CORS básicos
    res.setHeader('Access-Control-Allow-Origin', '*');
    res.setHeader('Access-Control-Allow-Methods', 'POST, OPTIONS');
    res.setHeader('Access-Control-Allow-Headers', 'Content-Type, Authorization');
    res.setHeader('Cache-Control', 'no-store');

    // Responde ao preflight do CORS
    if (req.method === 'OPTIONS') {
        return res.status(200).end();
    }

    if (req.method !== 'POST') {
        return res.status(405).json({ success: false, error: "Método não permitido." });
    }

    if (!isAuthorizedAdminRequest(req)) {
        return res.status(401).json({ success: false, error: 'Sessão administrativa inválida ou expirada.' });
    }

    const body = readBody(req);
    const config = body?.config;
    if (!isPlainObject(config)) {
        return res.status(400).json({ success: false, error: "Parâmetro 'config' não informado." });
    }

    const baseVersion = body.base_version;
    if (typeof baseVersion !== 'string' || !baseVersion) {
        return res.status(400).json({
            success: false,
            error: 'Recarregue o painel antes de salvar: a versão carregada não foi informada.'
        });
    }

    const shapeErrors = inspectConfigShape(config);
    if (shapeErrors.length > 0) {
        return res.status(400).json({ success: false, error: shapeErrors[0], errors: shapeErrors });
    }

    const suppliedSeo = config.seo && typeof config.seo === 'object' ? config.seo : {};
    const suppliedRobots = config.robots && typeof config.robots === 'object' ? config.robots : {};
    const hasModernRobots = Object.prototype.hasOwnProperty.call(suppliedRobots, 'txt');
    const hasLegacyRobots = Object.prototype.hasOwnProperty.call(suppliedSeo, 'robots_txt');
    const suppliedRobotsText = hasModernRobots ? suppliedRobots.txt : suppliedSeo.robots_txt;
    let normalizedRobotsText;

    if (hasModernRobots || hasLegacyRobots) {
        const robotsInspection = inspectRobotsText(suppliedRobotsText);
        if (robotsInspection.errors.length > 0) {
            return res.status(400).json({
                success: false,
                error: robotsInspection.errors[0],
                errors: robotsInspection.errors
            });
        }
        normalizedRobotsText = robotsInspection.normalized;
    }

    let submitted = config;
    if (Object.prototype.hasOwnProperty.call(config, 'custom_scripts')) {
        const scripts = inspectCustomScripts(config.custom_scripts);
        if (scripts.errors.length > 0) {
            return res.status(400).json({ success: false, error: scripts.errors[0], errors: scripts.errors });
        }
        submitted = { ...config, custom_scripts: scripts.normalized };
    }

    const unstorable = findUnstorableText(submitted);
    if (unstorable) {
        const where = unstorable.path ? `"${unstorable.path.slice(0, 100)}"` : 'um nome de campo';
        const error = `O texto em ${where} tem ${unstorable.problem}, que não dá para salvar. Apague e digite de novo.`;
        return res.status(400).json({ success: false, error, errors: [error] });
    }

    const { url: supabaseUrl, key: supabaseKey, configId } = getSupabaseCredentials();

    if (!supabaseUrl || !supabaseKey) {
        return res.status(500).json({
            success: false,
            error: "A integração do Supabase não está conectada ao projeto. Não é possível salvar alterações em nuvem."
        });
    }

    let writing = false;
    try {
        const currentResponse = await fetch(
            `${supabaseUrl}/rest/v1/configuracoes?id=eq.${encodeURIComponent(configId)}&select=dados`,
            {
                headers: {
                    apikey: supabaseKey,
                    Authorization: `Bearer ${supabaseKey}`
                },
                signal: AbortSignal.timeout(8000)
            }
        );

        if (!currentResponse.ok) {
            throw new Error(`Não foi possível preservar a configuração atual (${currentResponse.status}).`);
        }

        const [row] = await currentResponse.json();
        // null só quando não há linha: aí a gravação é uma inserção.
        const stored = row ? row.dados || {} : null;
        const currentConfig = stored || {};
        // Antes de enviar imagem ao Storage; a condição da própria gravação fecha o resto.
        if (baseVersion !== configVersion(currentConfig)) {
            return res.status(409).json({ success: false, code: 'conflict', error: CONFLICT_ERROR });
        }
        const configToSave = structuredClone(mergeStoredConfig(currentConfig, submitted, normalizedRobotsText, {
            hasModernRobots,
            hasLegacyRobots
        }));

        if (!restoreMediaReferences(configToSave, currentConfig)) {
            return res.status(400).json({
                success: false,
                error: 'Não foi possível localizar uma das imagens. Recarregue o painel e tente de novo.'
            });
        }
        await replaceEmbeddedImages(configToSave, {
            supabaseUrl,
            serviceRoleKey: process.env.SUPABASE_SERVICE_ROLE_KEY,
            configId
        });

        configToSave[REVISION_KEY] = crypto.randomBytes(12).toString('hex');
        writing = true;
        if (!await writeRemoteConfig(configToSave, stored, AbortSignal.timeout(8000))) {
            return res.status(409).json({ success: false, code: 'conflict', error: CONFLICT_ERROR });
        }

        return res.status(200).json({
            success: true,
            message: "Configuração atualizada com sucesso na nuvem do Supabase!",
            config: toAdminConfig(configToSave),
            has_places_key: hasSavedPlacesKey(configToSave),
            version: configVersion(configToSave)
        });
    } catch (error) {
        console.error("Erro ao salvar dados no Supabase:", error);
        // Sem resposta, o banco pode ter gravado ou não.
        const unconfirmed = writing && error.name === 'TimeoutError';
        return res.status(500).json({
            success: false,
            error: unconfirmed
                ? 'A gravação demorou demais e não foi confirmada. Recarregue o painel para ver o que foi salvo.'
                : 'Falha ao gravar na nuvem. Tente novamente.'
        });
    }
};

module.exports.mergeStoredConfig = mergeStoredConfig;
