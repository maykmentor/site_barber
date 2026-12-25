// Página pública (/) e /privacidade, prontas no servidor a partir da configuração do painel.
const fs = require('fs');
const path = require('path');
const { DEFAULT_CONFIG, DEMO_REVIEWS } = require('../assets/js/default-config');
const { injectBeforeBodyEnd, renderCustomScripts } = require('./_lib/custom-scripts');
const { toPublicConfig } = require('./_lib/public-config');
const { renderHomePage, renderPrivacyPage, renderUnavailablePage } = require('./_lib/render-page');
const { deriveSeo, injectSeoHead } = require('./_lib/seo');
const { loadRemoteConfig } = require('./_lib/supabase-config');

// Caminhos literais: é assim que a Vercel descobre quais arquivos levar para a função.
const PRIVACY_TEMPLATE = fs.readFileSync(path.join(process.cwd(), 'privacidade.html'), 'utf8');
const HOME_TEMPLATE = inlineStyles(fs.readFileSync(path.join(process.cwd(), 'index.html'), 'utf8'));

// Com o CSS dentro do HTML, a primeira pintura não espera outro arquivo. Sem ele, fica o <link>.
function inlineStyles(template) {
    try {
        const css = fs.readFileSync(path.join(process.cwd(), 'assets/css/app-compiled.min.css'), 'utf8').trim();
        return template.replace(/<link rel="stylesheet"[^>]*>/, () => `<style>${css}</style>`);
    } catch (error) {
        console.error('CSS da página fora da função; usando o arquivo:', error.message);
        return template;
    }
}

// A CDN entrega a cópia pronta e busca a nova por trás; se a busca falhar, mantém a anterior.
const PAGE_CACHE = 'public, max-age=0, s-maxage=60, stale-while-revalidate=604800, stale-if-error=604800';
const SHORT_CACHE = 'public, max-age=0, s-maxage=15';
const MEMORY_MS = 60 * 1000;
let memory = null;

// Nada salvo no painel ainda: a página mostra o modelo completo, com dados fictícios e noindex.
const TEMPLATE_SITE = {
    config: toPublicConfig(DEFAULT_CONFIG),
    demoReviews: DEMO_REVIEWS,
    scripts: '',
    isTemplate: true,
    cache: SHORT_CACHE
};

function getOrigin(req) {
    const host = req.headers?.['x-forwarded-host'] || req.headers?.host || 'localhost:3000';
    const protocol = req.headers?.['x-forwarded-proto'] || (host.includes('localhost') ? 'http' : 'https');
    return `${protocol}://${host}`;
}

// Erro ou demora do banco nunca vira modelo, que poria telefone e preço fictícios no site de um
// cliente: vale a última cópia boa ou a página de indisponível.
// Visita de anúncio traz endereço único (gclid, fbclid) e não aproveita a cópia da CDN. Para ela
// vale a configuração lida há pouco por esta instância, sem esperar o banco de novo.
async function loadSite(req) {
    const isUniqueUrl = Object.keys(req.query || {}).some(name => name !== 'view');
    if (isUniqueUrl && memory && Date.now() - memory.loadedAt < MEMORY_MS) return { ...memory, cache: PAGE_CACHE };

    try {
        const { config } = await loadRemoteConfig();
        if (!config) {
            memory = null;
            return TEMPLATE_SITE;
        }
        memory = { config: toPublicConfig(config), scripts: renderCustomScripts(config), loadedAt: Date.now() };
        return { ...memory, cache: PAGE_CACHE };
    } catch (error) {
        console.error('Erro ao carregar a configuração da página:', error.message);
        return memory && { ...memory, cache: SHORT_CACHE };
    }
}

module.exports = async (req, res) => {
    if (!['GET', 'HEAD'].includes(req.method)) {
        res.setHeader('Allow', 'GET, HEAD');
        return res.status(405).end();
    }

    const send = html => res.end(req.method === 'HEAD' ? undefined : html);
    res.setHeader('Content-Type', 'text/html; charset=utf-8');

    const site = await loadSite(req);
    if (!site) {
        res.setHeader('Cache-Control', 'no-store');
        res.setHeader('Retry-After', '60');
        res.status(503);
        return send(renderUnavailablePage());
    }

    const seo = deriveSeo(site.config, getOrigin(req), { hasRemoteConfig: !site.isTemplate });
    res.setHeader('Cache-Control', site.cache);
    res.status(200);

    if (req.query?.view === 'privacidade') {
        res.setHeader('X-Robots-Tag', 'noindex,follow');
        return send(renderPrivacyPage(PRIVACY_TEMPLATE, site.config, {
            canonical: new URL('/privacidade', seo.canonical).href,
            hasCustomScripts: Boolean(site.scripts)
        }));
    }

    res.setHeader('X-Robots-Tag', seo.robots);
    const page = injectSeoHead(renderHomePage(HOME_TEMPLATE, site.config, { demoReviews: site.demoReviews }), seo);
    return send(injectBeforeBodyEnd(page, site.scripts));
};
