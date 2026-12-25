// HTML da página pública, pronto no servidor, a partir da configuração do painel.
// Campo vazio esconde o trecho; botão sem texto ganha um nome neutro. Os dados fictícios do
// modelo ficam só em assets/js/default-config.js: aqui não entra dado de barbearia nenhuma.
// Para mudar a ordem das seções, mude a ordem da lista SECTIONS.
const { escapeHtml, getLocation, safeUrl } = require('./seo');

// ?v= de cada arquivo (hash do conteúdo). O teste confere e mostra o valor certo quando muda.
const VERSIONS = {
    'fonts/inter-bold.woff2': '80b0ff038e',
    'fonts/inter-regular.woff2': 'd77e3dbc1a',
    'fonts/spacegrotesk-bold.woff2': '6c454252b3',
    'images/cliente1.webp': '2a746bc52a',
    'images/cliente1-640.webp': 'b0f01c0a23',
    'images/cliente2.webp': '2a746bc52a',
    'images/cliente2-640.webp': 'b0f01c0a23',
    'images/corte1.webp': '84b3ad99b8',
    'images/corte1-640.webp': '450d61ef0c',
    'images/corte2.webp': '061a2d05b2',
    'images/corte2-640.webp': '29901eda75',
    'images/corte3.webp': '6ae4325237',
    'images/corte3-640.webp': '566ed8fb6d',
    'images/corte4.webp': 'e38604e5ad',
    'images/corte4-640.webp': '7ba3cfc57e',
    'images/externo.webp': '0323d73c14',
    'images/externo-640.webp': '79ec2c5b86',
    'images/hero-bg.webp': '97126554b6',
    'images/hero-bg-640.webp': 'ee3298ba50',
    'images/interno1.webp': '5f3fc39791',
    'images/interno1-640.webp': '82d6bd275e',
    'images/interno2.webp': '5f3fc39791',
    'images/interno2-640.webp': '82d6bd275e'
};

const DEFAULT_COLORS = { background: '#0e0e0e', surface: '#131313', primary: '#ffe8c7', secondary: '#ffb693' };
const DEFAULT_MESSAGE = 'Olá! Gostaria de agendar um horário na barbearia.';
const SHORT_MESSAGE = 'Olá! Gostaria de agendar um horário.';
const DEFAULT_TEAM_MESSAGE = 'Olá! Gostaria de agendar um horário com o barbeiro {nome}.';
const DEFAULT_BUTTON = 'Agendar no WhatsApp';
const GALLERY_PREVIEW = 6;
const CATEGORIES = [
    ['cortes', 'Cortes & Serviços'],
    ['interno', 'Ambiente Interno'],
    ['externo', 'Ambiente Externo'],
    ['clientes', 'Nossos Clientes']
];

// Contornos dos mesmos ícones Material Symbols do painel (docs/assets.md).
const ICONS = {
    chat: 'M240 560H560V480H240ZM240 440H720V360H240ZM240 320H720V240H240ZM80 880V160Q80 127 104 104Q127 80 160 80H800Q833 80 856 104Q880 127 880 160V640Q880 673 856 696Q833 720 800 720H240ZM206 640H800V160H160V685Z',
    check_circle: 'M424 664 706 382 650 326 424 552 310 438 254 494ZM480 880Q397 880 324 848Q251 817 197 763Q143 709 112 636Q80 563 80 480Q80 397 112 324Q143 251 197 197Q251 143 324 112Q397 80 480 80Q563 80 636 112Q709 143 763 197Q817 251 848 324Q880 397 880 480Q880 563 848 636Q817 709 763 763Q709 817 636 848Q563 880 480 880ZM480 800Q614 800 707 707Q800 614 800 480Q800 346 707 253Q614 160 480 160Q346 160 253 253Q160 346 160 480Q160 614 253 707Q346 800 480 800Z',
    close: 'M256 760 200 704 424 480 200 256 256 200 480 424 704 200 760 256 536 480 760 704 704 760 480 536Z',
    directions: 'M320 600H400V480H540V580L680 440L540 300V400H360Q343 400 332 412Q320 423 320 440ZM480 880Q465 880 450 874Q436 868 424 856L104 536Q92 524 86 510Q80 495 80 480Q80 465 86 450Q92 436 104 424L424 104Q436 92 450 86Q465 80 480 80Q495 80 510 86Q524 92 536 104L856 424Q868 436 874 450Q880 465 880 480Q880 495 874 510Q868 524 856 536L536 856Q524 868 510 874Q495 880 480 880ZM320 640 480 800 800 480 480 160 160 480Z',
    location_on: 'M480 480Q513 480 536 456Q560 433 560 400Q560 367 536 344Q513 320 480 320Q447 320 424 344Q400 367 400 400Q400 433 424 456Q447 480 480 480ZM480 774Q602 662 661 570Q720 479 720 408Q720 299 650 230Q581 160 480 160Q379 160 310 230Q240 299 240 408Q240 479 299 570Q358 662 480 774ZM480 880Q319 743 240 626Q160 508 160 408Q160 258 256 169Q353 80 480 80Q607 80 704 169Q800 258 800 408Q800 508 720 626Q641 743 480 880Z',
    menu: 'M120 720V640H840V720ZM120 520V440H840V520ZM120 320V240H840V320Z',
    schedule: 'M612 668 668 612 520 464V280H440V496ZM480 880Q397 880 324 848Q251 817 197 763Q143 709 112 636Q80 563 80 480Q80 397 112 324Q143 251 197 197Q251 143 324 112Q397 80 480 80Q563 80 636 112Q709 143 763 197Q817 251 848 324Q880 397 880 480Q880 563 848 636Q817 709 763 763Q709 817 636 848Q563 880 480 880ZM480 800Q613 800 706 706Q800 613 800 480Q800 347 706 254Q613 160 480 160Q347 160 254 254Q160 347 160 480Q160 613 254 706Q347 800 480 800Z',
    sentiment_dissatisfied: 'M620 440Q645 440 662 422Q680 405 680 380Q680 355 662 338Q645 320 620 320Q595 320 578 338Q560 355 560 380Q560 405 578 422Q595 440 620 440ZM340 440Q365 440 382 422Q400 405 400 380Q400 355 382 338Q365 320 340 320Q315 320 298 338Q280 355 280 380Q280 405 298 422Q315 440 340 440ZM276 680H342Q364 643 400 622Q437 600 480 600Q523 600 560 622Q596 643 618 680H684Q659 617 604 578Q548 540 480 540Q412 540 356 578Q301 617 276 680ZM480 880Q397 880 324 848Q251 817 197 763Q143 709 112 636Q80 563 80 480Q80 397 112 324Q143 251 197 197Q251 143 324 112Q397 80 480 80Q563 80 636 112Q709 143 763 197Q817 251 848 324Q880 397 880 480Q880 563 848 636Q817 709 763 763Q709 817 636 848Q563 880 480 880ZM480 800Q614 800 707 707Q800 614 800 480Q800 346 707 253Q614 160 480 160Q346 160 253 253Q160 346 160 480Q160 614 253 707Q346 800 480 800Z',
    workspace_premium: 'M387 548 422 434 330 360H444L480 248L516 360H630L537 434L572 548L480 477ZM240 920V611Q202 569 181 515Q160 461 160 400Q160 266 253 173Q346 80 480 80Q614 80 707 173Q800 266 800 400Q800 461 779 515Q758 569 720 611V920L480 840ZM480 640Q580 640 650 570Q720 500 720 400Q720 300 650 230Q580 160 480 160Q380 160 310 230Q240 300 240 400Q240 500 310 570Q380 640 480 640ZM320 801 480 760 640 801V677Q605 697 564 708Q524 720 480 720Q436 720 396 708Q355 697 320 677Z'
};

const SECTION = 'py-14 md:py-section-gap px-container-padding w-full max-w-[1200px] mx-auto scroll-mt-16';
const GOLD_BUTTON = 'inline-flex items-center justify-center gap-3 text-center gold-gradient text-on-primary font-bold uppercase tracking-wider gold-glow gold-glow-hover transition-transform duration-300 hover:scale-[1.03] active:scale-95';
const OUTLINE_BUTTON = 'dynamic-outline-button inline-flex items-center justify-center gap-2 text-center border uppercase tracking-wider transition-colors duration-300';
const MENU_LINK = 'text-on-surface-variant hover:text-primary transition-colors uppercase';
const TEXT_LINK = 'text-primary-container underline underline-offset-4 decoration-gold/40 hover:decoration-gold';

/* ---------- HTML com escape automático ---------- */

class Markup {
    constructor(value) {
        this.value = value;
    }

    toString() {
        return this.value;
    }
}

const raw = value => new Markup(value);

function toMarkup(value) {
    if (value instanceof Markup) return value.value;
    if (Array.isArray(value)) return value.map(toMarkup).join('');
    if (value === null || value === undefined || typeof value === 'boolean') return '';
    return escapeHtml(String(value));
}

// Só o texto fixo do modelo perde a indentação; os valores entram escapados e intactos.
function html(parts, ...values) {
    return raw(parts.reduce((result, part, index) => (
        result + part.replace(/\s*\n\s*/g, '\n') + (index < values.length ? toMarkup(values[index]) : '')
    ), ''));
}

const attr = (name, value) => (value ? raw(` ${name}="${escapeHtml(value)}"`) : '');

function icon(name, className = '') {
    return html`<svg class="icon ${className}" aria-hidden="true"><use href="#i-${name}"/></svg>`;
}

function renderIconSprite(body) {
    const used = Object.keys(ICONS).filter(name => body.includes(`href="#i-${name}"`));
    const symbols = used.map(name => `<symbol id="i-${name}" viewBox="0 0 960 960"><path d="${ICONS[name]}"/></symbol>`);
    return `<svg width="0" height="0" class="absolute" aria-hidden="true">${symbols.join('')}</svg>`;
}

/* ---------- Leitura dos campos do painel ---------- */

const text = value => (typeof value === 'string' || typeof value === 'number' ? String(value).trim() : '');
const line = value => text(value).replace(/\s+/g, ' ');
const firstLetter = value => (Array.from(value)[0] || '').toUpperCase();
const list = value => (Array.isArray(value) ? value : []);
const encode = value => encodeURIComponent(value.toWellFormed());
const asset = file => `/assets/${file}?v=${VERSIONS[file]}`;

// "65", "65,00", "1.200" e "R$ 65" viram número; outro texto ("Sob consulta") aparece como está.
function parsePrice(value) {
    const typed = line(value).replace(/^R\$\s*/i, '');
    let amount = null;
    if (/^\d+\.\d{1,2}$/.test(typed)) amount = Number(typed);
    else if (/^(?:\d{1,3}(?:\.\d{3})+|\d+)(?:,\d{1,2})?$/.test(typed)) amount = Number(typed.replace(/\./g, '').replace(',', '.'));
    if (!typed || amount === 0) return { label: '', amount: null };
    return { label: /^\d/.test(typed) ? `R$ ${typed}` : typed, amount };
}

function parseRating(general) {
    const rating = Number(line(general.google_rating).replace(',', '.'));
    const total = Number(text(general.google_reviews_count).replace(/\D/g, ''));
    if (!(rating > 0 && rating <= 5) || !total) return null;
    return {
        score: rating.toFixed(1).replace('.', ','),
        total: `${total.toLocaleString('pt-BR')} ${total === 1 ? 'avaliação' : 'avaliações'}`
    };
}

// Endereço da imagem; as de assets/ ganham versão e um tamanho para celular.
function resolveImage(value) {
    let url;
    try {
        url = new URL(text(value) || 'about:blank', 'http://local/');
    } catch (_error) {
        return null;
    }
    if (url.origin !== 'http://local') return /^https?:$/.test(url.protocol) ? { src: url.href, srcset: '' } : null;
    const file = url.pathname.replace(/^\/assets\//, '');
    if (!VERSIONS[file]) return { src: `${url.pathname}${url.search}`, srcset: '' };
    return { src: asset(file), srcset: `${asset(file.replace('.webp', '-640.webp'))} 640w, ${asset(file)} 1024w` };
}

function resolvePicture(desktop, mobile) {
    const small = resolveImage(mobile);
    const main = resolveImage(desktop) || small;
    return main && { main, small: small && small.src !== main.src ? small : null };
}

// Aceita o endereço do mapa ou o código <iframe> inteiro que o Google oferece.
function resolveMapUrl(value) {
    const source = /<iframe[^>]*\ssrc=["']([^"']+)/i.exec(text(value))?.[1].replace(/&amp;/g, '&') || text(value);
    return safeUrl(source);
}

function readGtmId(config) {
    const id = text(config?.integrations?.gtm_id);
    return /^GTM-[A-Z0-9]+$/i.test(id) ? id : '';
}

function buildPage(config) {
    const section = key => (config?.[key] && typeof config[key] === 'object' ? config[key] : {});
    const general = section('general');
    const buttons = section('buttons');
    const name = line(general.name);
    const phone = text(general.whatsapp);
    const digits = phone.replace(/\D/g, '');
    const placesId = line(section('integrations').places_id);

    const services = list(config?.services)
        .map((service, index) => ({
            index,
            name: line(service?.name),
            desc: text(service?.desc),
            price: parsePrice(service?.price),
            typedPrice: text(service?.price),
            button: line(buttons[`serv_${index}`]) || 'Agendar'
        }))
        .filter(service => service.name);
    const cheapest = services
        .filter(service => service.price.amount)
        .sort((a, b) => a.price.amount - b.price.amount)[0];

    const photos = list(config?.gallery)
        .map(item => ({
            category: text(item?.category) || 'cortes',
            title: line(item?.title),
            desc: text(item?.desc),
            picture: resolvePicture(item?.img, item?.img_mobile)
        }));

    return {
        name,
        phone,
        whatsapp: digits.length >= 8 ? digits : '',
        placesId,
        googleUrl: placesId
            && `https://www.google.com/maps/search/?api=1&query=${encode(name || 'Barbearia')}&query_place_id=${encode(placesId)}`,
        gtmId: readGtmId(config),
        rating: parseRating(general),
        city: getLocation(config).label,
        minPrice: cheapest?.price.label || '',
        services,
        team: photos.filter(photo => photo.category === 'equipe' && (photo.picture || photo.title)),
        photos: photos.filter(photo => photo.category !== 'equipe' && photo.picture),
        general,
        buttons,
        hero: section('hero'),
        about: section('about'),
        servicesSection: section('services_section'),
        teamSection: section('team_section'),
        location: section('location'),
        colors: section('colors')
    };
}

/* ---------- Peças ---------- */

function renderImage(picture, { alt, sizes, className, width, height, attributes = raw(' loading="lazy" decoding="async"') }) {
    const { main, small } = picture;
    const img = html`<img src="${main.src}"${attr('srcset', main.srcset)}${attr('sizes', main.srcset && sizes)} alt="${alt}" width="${width}" height="${height}" class="${className}"${attributes}>`;
    if (!small) return img;
    return html`<picture class="contents"><source class="hidden" media="(max-width: 767px)" srcset="${small.srcset || small.src}"${attr('sizes', small.srcset && sizes)}>${img}</picture>`;
}

// Link pronto do WhatsApp. Os data-* alimentam o evento click_whatsapp (assets/js/site.js).
function renderWhatsappLink(page, { id, message = DEFAULT_MESSAGE, label, iconName, iconClass, className, data = {} }) {
    if (!page.whatsapp) return '';
    const href = `https://wa.me/${page.whatsapp}?text=${encode(message)}`;
    return html`<a id="${id}" class="wa-link ${className}" href="${href}"${Object.entries(data).map(([key, value]) => attr(`data-${key}`, value))}>${iconName && icon(iconName, iconClass)}<span>${label}</span></a>`;
}

function renderHeading({ id, title, subtitle, margin = 'mb-10 md:mb-16' }) {
    return html`<div class="text-center ${margin}" data-reveal>
        <h2 id="${id}" class="font-display text-3xl md:text-5xl font-bold text-primary mb-4 whitespace-pre-line">${title}</h2>
        <div class="w-16 h-1 gold-gradient mx-auto rounded-full"></div>
        ${subtitle && html`<p class="mt-6 text-on-surface-variant max-w-2xl mx-auto font-light whitespace-pre-line">${subtitle}</p>`}
    </div>`;
}

function renderLogo(page) {
    const picture = resolvePicture(page.general.logo_url, page.general.logo_url_mobile);
    if (picture) {
        return renderImage(picture, {
            alt: page.name,
            width: 36,
            height: 36,
            className: 'h-9 w-9 shrink-0 object-contain rounded-lg',
            attributes: raw(' decoding="async" fetchpriority="low"')
        });
    }
    return html`<svg class="h-9 w-9 shrink-0" viewBox="0 0 100 100" aria-hidden="true">
        <defs><linearGradient id="gold-grad" x1="30" y1="25" x2="70" y2="75" gradientUnits="userSpaceOnUse"><stop offset="0%" stop-color="var(--dynamic-primary)"/><stop offset="100%" stop-color="var(--dynamic-secondary)"/></linearGradient></defs>
        <rect width="100" height="100" rx="4" fill="#131313"/>
        <text x="50" y="70" class="font-display" font-size="60" font-weight="bold" text-anchor="middle" fill="url(#gold-grad)">${firstLetter(page.name) || 'B'}</text>
    </svg>`;
}

function renderBrand(page) {
    return html`${renderLogo(page)}
        ${page.name && html`<span class="font-display font-bold text-[clamp(1rem,4.8vw,1.25rem)] leading-tight tracking-wider uppercase text-primary text-glow">${page.name}</span>`}`;
}

/* ---------- Seções ---------- */

function renderNav(page, links) {
    const label = line(page.buttons.nav_reservar) || DEFAULT_BUTTON;
    const data = { section: 'navigation' };
    return html`<nav id="navbar" aria-label="Principal" class="fixed top-0 inset-x-0 z-50 py-4 backdrop-blur-[20px] shadow-[0px_20px_40px_rgba(0,0,0,0.5)] transition-[padding,background-color] duration-300">
        <div class="flex justify-between items-center gap-4 px-container-padding max-w-[1200px] mx-auto">
            <div class="flex items-center gap-3">${renderBrand(page)}</div>
            ${links.length > 0 && html`<div class="hidden lg:flex gap-8 items-center">
                ${links.map(link => html`<a class="${MENU_LINK} text-sm font-medium tracking-wide" href="#${link.id}">${link.menu}</a>`)}
            </div>`}
            <div class="flex items-center gap-2">
                ${renderWhatsappLink(page, { id: 'cta-nav', label, data, className: `hidden md:inline-flex ${GOLD_BUTTON} text-xs px-6 py-3 rounded-2xl` })}
                ${(links.length > 0 || page.whatsapp) && html`<details id="menu" class="lg:hidden">
                    <summary aria-label="Menu" class="list-none cursor-pointer p-2.5 -mr-2.5 text-primary-container">${icon('menu', 'icon-open')}${icon('close', 'icon-close')}</summary>
                    <div class="absolute inset-x-0 top-full bg-surface-container-high/95 p-6 shadow-2xl border-t border-outline-variant/30 flex flex-col gap-3">
                        ${links.map(link => html`<a class="${MENU_LINK} py-2 text-base font-semibold tracking-wider" href="#${link.id}">${link.menu}</a>`)}
                        ${renderWhatsappLink(page, { id: 'cta-menu', label, data, iconName: 'chat', className: `${GOLD_BUTTON} text-sm py-4 rounded-2xl` })}
                    </div>
                </details>`}
            </div>
        </div>
    </nav>`;
}

function resolveHeroImage(page) {
    const typed = Number.parseFloat(text(page.hero.bg_opacity).replace(',', '.'));
    const opacity = Number.isFinite(typed) ? Math.min(Math.max(typed, 0), 100) / 100 : 0.25;
    const picture = opacity > 0 ? resolvePicture(page.hero.bg_image, page.hero.bg_image_mobile) : null;
    return picture && { ...picture, opacity };
}

function renderHeroPreload(page) {
    const image = resolveHeroImage(page);
    if (!image) return '';
    const link = (source, media) => html`<link rel="preload" as="image" href="${source.src}"${attr('imagesrcset', source.srcset)}${attr('imagesizes', source.srcset && '100vw')}${attr('media', media)} fetchpriority="high">`;
    if (!image.small) return link(image.main);
    return html`${link(image.small, '(max-width: 767px)')}${link(image.main, '(min-width: 768px)')}`;
}

function renderRating(page) {
    if (!page.rating) return '';
    const content = html`<span class="text-primary-container font-semibold tracking-wider text-xs uppercase">★ ${page.rating.score} no Google</span> <span class="text-on-surface-variant text-xs">· ${page.rating.total}</span>`;
    const className = 'inline-flex items-center gap-1.5 bg-surface-container-high/80 backdrop-blur-md px-4 py-2.5 rounded-full border border-outline-variant/20';
    return page.googleUrl
        ? html`<a href="${page.googleUrl}" target="_blank" rel="noopener" class="${className} hover:border-gold/30">${content}</a>`
        : html`<p class="${className}">${content}</p>`;
}

function renderHero(page) {
    const subtitle = text(page.hero.subtitle);
    const facts = [page.minPrice && `Serviços a partir de ${page.minPrice}`, line(page.location.hours), page.city]
        .filter(Boolean)
        .map(fact => html`<span class="block sm:inline">${fact}</span>`);
    const image = resolveHeroImage(page);
    const background = image && renderImage(image, {
        alt: page.name ? `${page.name} — interior` : 'Interior da barbearia',
        sizes: '100vw',
        width: 1024,
        height: 1024,
        className: 'w-full h-full object-cover mix-blend-luminosity',
        attributes: raw(` id="hero-bg-img" fetchpriority="high" style="opacity:${image.opacity}"`)
    });
    return html`<section id="inicio" class="relative hero-height flex items-center pt-[88px] pb-10 md:pt-[100px] md:pb-section-gap overflow-hidden">
        ${background && html`<div class="absolute inset-0">
            ${background}
            <div class="absolute inset-0 bg-gradient-to-t from-background to-transparent"></div>
            <div class="absolute inset-0 bg-gradient-to-r from-background to-transparent"></div>
        </div>`}
        <div class="relative w-full max-w-[1200px] mx-auto px-container-padding flex flex-col items-start gap-5 md:gap-8">
            ${renderRating(page)}
            <h1 id="hero-title" class="font-display text-4xl sm:text-5xl md:text-7xl lg:text-[5.5rem] font-bold text-primary max-w-4xl leading-[1.02] tracking-tighter whitespace-pre-line">${text(page.hero.title) || page.name || 'Barbearia'}</h1>
            ${subtitle && html`<p id="hero-subtitle" class="text-base sm:text-xl text-on-surface-variant max-w-2xl leading-relaxed font-light whitespace-pre-line">${subtitle}</p>`}
            ${facts.length > 0 && html`<p id="hero-facts" class="text-sm sm:text-base text-on-surface leading-relaxed">${raw(facts.join(' <span class="hidden sm:inline text-primary-container">·</span> '))}</p>`}
            <div class="flex flex-col sm:flex-row gap-3 sm:gap-4 w-full sm:w-auto">
                ${renderWhatsappLink(page, { id: 'cta-hero', label: line(page.buttons.hero_primary) || DEFAULT_BUTTON, iconName: 'chat', data: { section: 'general' }, className: `${GOLD_BUTTON} text-sm px-8 py-4 md:py-5 rounded-2xl` })}
                ${page.services.length > 0 && html`<a class="${OUTLINE_BUTTON} backdrop-blur-sm font-semibold text-sm px-8 py-4 md:py-5 rounded-2xl" href="#services">${line(page.buttons.hero_secondary) || 'Ver serviços'}</a>`}
            </div>
            ${page.whatsapp && html`<p class="text-xs sm:text-sm text-on-surface-variant">O WhatsApp abre com a mensagem pronta. É só enviar.</p>`}
        </div>
    </section>`;
}

function renderServices(page) {
    if (!page.services.length) return '';
    const columns = { 1: 'max-w-xl mx-auto', 2: 'md:grid-cols-2' }[page.services.length] || 'lg:grid-cols-3';
    const button = service => renderWhatsappLink(page, {
        id: `serv-${service.index}-btn`,
        message: `Olá! Gostaria de agendar o serviço ${service.name} na barbearia.`,
        label: service.button,
        data: { section: 'services', service: service.name, category: 'service', price: service.typedPrice },
        className: `mt-auto ${OUTLINE_BUTTON} text-xs font-bold px-4 py-3.5 rounded-2xl`
    });
    return html`<section id="services" class="${SECTION}">
        ${renderHeading({ id: 'services-section-title', title: text(page.servicesSection.title) || 'Serviços', subtitle: text(page.servicesSection.subtitle) })}
        <ul class="grid gap-4 md:gap-8 ${columns}">
            ${page.services.map(service => html`<li class="flex flex-col gap-5 bg-[#131313] rounded-2xl p-6 md:p-8 border border-outline-variant/10 hover:border-outline-variant/30 hover:bg-[#1a1919] transition-colors duration-300" data-reveal>
                <div class="flex items-baseline justify-between gap-4">
                    <h3 id="serv-${service.index}-name" class="font-display text-xl md:text-2xl font-semibold text-on-surface">${service.name}</h3>
                    ${service.price.label && html`<p id="serv-${service.index}-price" class="shrink-0 max-w-[50%] text-right font-display font-semibold text-xl text-primary-container">${service.price.label}</p>`}
                </div>
                ${service.desc && html`<div>
                    <p id="serv-${service.index}-desc" class="text-sm text-on-surface-variant leading-relaxed font-light whitespace-pre-line line-clamp-3">${service.desc}</p>
                    <button type="button" hidden data-more aria-expanded="false" aria-controls="serv-${service.index}-desc" aria-describedby="serv-${service.index}-name" class="${TEXT_LINK} mt-1 py-2 text-xs font-semibold">Ler mais</button>
                </div>`}
                ${button(service)}
            </li>`)}
        </ul>
    </section>`;
}

// Sem `review`, sai o cartão vazio que o site.js preenche com cada avaliação do Google.
function renderReviewCard(review) {
    return html`<li class="shrink-0 snap-center w-[85vw] max-w-[320px] lg:w-auto lg:max-w-none bg-[#131313] rounded-xl p-6 md:p-8 border border-outline-variant/10 flex flex-col justify-between gap-4">
        <div>
            <p data-stars class="mb-3 text-base tracking-widest text-primary-container" role="img"${attr('aria-label', review && `Nota ${review.rating} de 5`)}>${review && '★'.repeat(review.rating) + '☆'.repeat(5 - review.rating)}</p>
            <p data-text class="text-sm text-on-surface-variant leading-relaxed font-light italic break-words">${review && `“${review.text}”`}</p>
        </div>
        <a data-author class="flex items-center gap-3 pt-4 border-t border-outline-variant/20 group">
            <span data-photo class="w-10 h-10 shrink-0 rounded-full overflow-hidden bg-surface-container text-primary-container font-semibold flex items-center justify-center">${review && firstLetter(review.author_name)}</span>
            <span class="min-w-0">
                <span data-name class="block text-sm font-semibold text-on-surface group-hover:text-primary break-words">${review?.author_name}</span>
                <span data-time class="block text-xs text-on-surface-variant font-light">${review?.relative_time_description}</span>
            </span>
        </a>
    </li>`;
}

// As do Google saem escondidas: o site.js as busca quando a pessoa chega perto e só então mostra.
// Os depoimentos de exemplo só existem no modelo e já vêm prontos.
function renderReviews(page) {
    const isDemo = page.demoReviews.length > 0;
    if (!isDemo && !page.placesId) return '';
    return html`${!isDemo && html`<div id="reviews-anchor"></div>`}
    <section id="reviews" class="${SECTION}"${!isDemo && raw(' hidden')}>
        ${renderHeading({ id: 'reviews-title', title: 'O que dizem no Google', subtitle: 'Avaliações mais recentes · Google Maps' })}
        <ul id="reviews-list" class="flex lg:grid lg:grid-cols-3 gap-4 overflow-x-auto lg:overflow-visible snap-x snap-mandatory no-scrollbar -mx-6 px-6 py-1 lg:mx-0 lg:px-0">${page.demoReviews.map(renderReviewCard)}</ul>
        ${!isDemo && html`<template id="review-template">${renderReviewCard()}</template>`}
        ${page.googleUrl && html`<p class="mt-8 text-center"><a href="${page.googleUrl}" target="_blank" rel="noopener" class="${TEXT_LINK} inline-block py-2 text-sm font-semibold">Ver todas no Google Maps</a></p>`}
    </section>`;
}

function renderTeam(page) {
    if (!page.team.length) return '';
    const template = text(page.teamSection.wa_message_template) || DEFAULT_TEAM_MESSAGE;
    const columns = { 1: 'md:max-w-xs md:mx-auto', 2: 'md:grid-cols-2 md:max-w-2xl md:mx-auto', 3: 'md:grid-cols-3' }[page.team.length] || 'md:grid-cols-3 lg:grid-cols-4';
    const button = (barber, position) => renderWhatsappLink(page, {
        id: `cta-team-${position}`,
        message: barber.title ? template.replace(/\{nome\}/gi, () => barber.title) : DEFAULT_MESSAGE,
        label: barber.title ? `Agendar com ${barber.title.split(' ')[0]}` : 'Agendar',
        iconName: 'schedule',
        iconClass: 'hidden md:block',
        data: {
            section: 'team',
            ...(barber.title && { service: 'Agendamento com profissional', category: 'professional_booking', professional: barber.title })
        },
        className: `${OUTLINE_BUTTON} min-h-[44px] text-xs font-bold px-3 py-2 md:py-3 rounded-xl`
    });
    const photo = ({ picture, title }) => {
        if (picture) return renderImage(picture, { alt: title || 'Barbeiro', sizes: '(max-width: 767px) 96px, 380px', width: 600, height: 800, className: 'w-full h-full object-cover' });
        const names = title.split(' ');
        const initials = firstLetter(names[0]) + (names.length > 1 ? firstLetter(names[names.length - 1]) : '');
        return html`<span aria-hidden="true" class="font-display font-bold text-3xl md:text-6xl text-primary-container">${initials}</span>`;
    };
    return html`<section id="team-section" class="${SECTION}">
        ${renderHeading({ id: 'team-section-title', title: text(page.teamSection.title) || 'Nossos barbeiros', subtitle: text(page.teamSection.subtitle), margin: 'mb-8 md:mb-16' })}
        <ul class="grid gap-3 md:gap-8 ${columns}">
            ${page.team.map((barber, index) => html`<li class="flex md:flex-col items-center md:items-stretch gap-4 md:gap-0 p-3 md:p-0 bg-[#131313] rounded-2xl overflow-hidden border border-outline-variant/10 hover:border-gold/20 transition-colors duration-300" data-reveal>
                <div class="shrink-0 w-24 h-24 md:w-full md:h-auto md:aspect-[3/4] rounded-xl md:rounded-none overflow-hidden bg-surface-container flex items-center justify-center">${photo(barber)}</div>
                <div class="flex flex-col flex-grow md:justify-between gap-2 md:gap-4 min-w-0 md:p-6 md:text-center">
                    ${(barber.title || barber.desc) && html`<div>
                        ${barber.title && html`<h3 class="font-display text-lg md:text-xl font-bold text-primary tracking-wide">${barber.title}</h3>`}
                        ${barber.desc && html`<p class="mt-0.5 text-xs text-on-surface-variant font-light whitespace-pre-line">${barber.desc}</p>`}
                    </div>`}
                    ${button(barber, index + 1)}
                </div>
            </li>`)}
        </ul>
    </section>`;
}

function renderGallery(page) {
    const { photos } = page;
    if (!photos.length) return '';
    const labels = new Map(CATEGORIES);
    const filters = CATEGORIES.filter(([key]) => photos.some(photo => photo.category === key));
    const describe = photo => [photo.title || labels.get(photo.category) || 'Foto', page.name].filter(Boolean).join(' — ');
    const filterButton = (key, label, pressed) => html`<button type="button" data-filter="${key}" aria-pressed="${String(pressed)}" class="px-4 py-2.5 rounded-full text-xs font-bold uppercase tracking-wider border transition-colors duration-300 border-outline-variant/30 text-on-surface-variant hover:text-primary hover:border-gold/50 aria-pressed:bg-gold/10 aria-pressed:text-primary-container aria-pressed:border-gold/30">${label}</button>`;
    return html`<section id="gallery" class="${SECTION}">
        ${renderHeading({ id: 'gallery-title', title: 'Conheça o espaço', subtitle: 'Fotos do ambiente, dos cortes e dos clientes.', margin: 'mb-8' })}
        ${filters.length > 1 && html`<div role="group" aria-label="Filtrar fotos" data-js class="flex flex-wrap justify-center gap-2 mb-8">
            ${filterButton('all', 'Todos', true)}
            ${filters.map(([key, label]) => filterButton(key, label, false))}
        </div>`}
        <div id="gallery-frame" class="-mx-6 md:mx-0">
            <ul id="gallery-list" class="relative flex md:grid md:grid-cols-3 gap-4 md:gap-6 overflow-x-auto md:overflow-visible snap-x snap-mandatory no-scrollbar px-6 py-1 md:px-0">
                ${photos.map((photo, index) => html`<li data-category="${photo.category}"${index >= GALLERY_PREVIEW && raw(' data-extra')} class="shrink-0 snap-center w-[85vw] max-w-[320px] md:w-auto md:max-w-none">
                    <a href="${photo.picture.main.src}" data-lightbox${attr('data-caption', photo.title)} class="group block relative aspect-[4/3] rounded-xl overflow-hidden border border-outline-variant/10 shadow-lg bg-surface-container">
                        ${renderImage(photo.picture, { alt: describe(photo), sizes: '(max-width: 767px) 320px, 380px', width: 800, height: 600, className: 'w-full h-full object-cover md:group-hover:scale-110 transition-transform duration-500' })}
                        ${(photo.title || photo.desc) && html`<span class="absolute inset-x-0 bottom-0 p-4 pt-10 bg-gradient-to-t from-night/90 to-transparent">
                            ${photo.title && html`<span class="block font-display font-semibold text-base tracking-wide text-primary-container">${photo.title}</span>`}
                            ${photo.desc && html`<span class="block mt-0.5 text-xs text-on-surface-variant font-light">${photo.desc}</span>`}
                        </span>`}
                    </a>
                </li>`)}
            </ul>
        </div>
        ${photos.length > 1 && html`<p id="gallery-counter" aria-hidden="true" data-js class="md:hidden mt-3 text-center text-sm text-on-surface-variant">1 / ${photos.length}</p>`}
        ${photos.length > GALLERY_PREVIEW && html`<div id="gallery-more" data-js class="mt-8 text-center"><button type="button" class="hidden md:inline-flex ${OUTLINE_BUTTON} text-xs font-bold px-6 py-3.5 rounded-2xl">Ver todas as fotos (${photos.length})</button></div>`}
    </section>`;
}

function renderLocation(page) {
    const { location, buttons } = page;
    const address = text(location.address);
    const hours = text(location.hours);
    const desc = text(location.desc);
    const map = resolveMapUrl(location.map_iframe);
    if (!address && !hours && !desc && !map) return '';

    const eyebrow = 'Onde Estamos';
    const title = text(location.title) || eyebrow;
    const directions = safeUrl(text(location.directions_url))
        || (address && `https://www.google.com/maps/dir/?api=1&destination=${encode(line(address))}`);
    const detail = (iconName, label, value) => value && html`<div class="flex items-start gap-4">
        <div class="w-10 h-10 rounded-full bg-surface-container flex items-center justify-center text-primary-container shrink-0">${icon(iconName)}</div>
        <div>
            <h3 class="text-sm font-semibold text-on-surface">${label}</h3>
            <p class="text-sm text-on-surface-variant font-light whitespace-pre-line">${value}</p>
        </div>
    </div>`;
    return html`<section id="location" class="${SECTION}">
        <div class="grid gap-10 md:gap-12 items-center ${map && 'md:grid-cols-2'}">
            <div class="flex flex-col gap-6" data-reveal>
                ${title.toLowerCase() !== eyebrow.toLowerCase() && html`<p class="text-primary-container font-semibold tracking-widest text-xs uppercase">${eyebrow}</p>`}
                <h2 id="location-sec-title" class="font-display text-3xl md:text-5xl font-bold text-primary whitespace-pre-line">${title}</h2>
                <div class="w-16 h-1 gold-gradient rounded-full"></div>
                ${desc && html`<p class="text-on-surface-variant font-light leading-relaxed whitespace-pre-line">${desc}</p>`}
                ${detail('location_on', 'Endereço', address)}
                ${detail('schedule', 'Horário de Funcionamento', hours)}
                <div class="flex flex-col sm:flex-row gap-4 mt-2">
                    ${directions && html`<a class="${GOLD_BUTTON} text-xs px-6 py-4 rounded-xl" href="${directions}" target="_blank" rel="noopener">${icon('directions')}<span>${line(buttons.loc_directions) || 'Como chegar'}</span></a>`}
                    ${renderWhatsappLink(page, { id: 'cta-location', message: SHORT_MESSAGE, label: line(buttons.loc_reception) || 'Falar no WhatsApp', data: { section: 'location' }, className: `${OUTLINE_BUTTON} font-semibold text-xs px-6 py-4 rounded-xl` })}
                </div>
            </div>
            ${map && html`<div id="map" class="aspect-[4/3] rounded-xl overflow-hidden border border-outline-variant/20 shadow-2xl bg-surface-container">
                <iframe title="${page.name ? `Mapa: ${page.name}` : 'Mapa'}" class="w-full h-full border-0 dark-map" src="${map}" loading="lazy" allowfullscreen referrerpolicy="no-referrer-when-downgrade"></iframe>
            </div>`}
        </div>
    </section>`;
}

function renderAbout(page) {
    const items = value => list(value).map(text).filter(Boolean);
    const problems = items(page.about.problems);
    const solutions = items(page.about.solutions);
    if (!problems.length && !solutions.length) return '';

    const title = text(page.about.section_title);
    const cardTitle = (value, className) => text(value) && html`<h3 class="font-display text-2xl md:text-3xl font-semibold whitespace-pre-line ${className}">${text(value)}</h3>`;
    // Destaca o que vem antes do primeiro ":".
    const highlight = value => {
        const colon = value.indexOf(':');
        return colon > 0 ? html`<strong class="font-semibold">${value.slice(0, colon + 1)}</strong>${value.slice(colon + 1)}` : value;
    };
    return html`<section id="about" class="${SECTION}">
        ${renderHeading({ id: 'about-section-title', title: title || 'Sobre', subtitle: text(page.about.section_subtitle) })}
        <div class="grid gap-gutter md:gap-12 ${problems.length && solutions.length ? 'md:grid-cols-2' : 'max-w-2xl mx-auto'}">
            ${problems.length > 0 && html`<div class="bg-surface-container-low rounded-2xl p-6 md:p-12 flex flex-col gap-6 relative overflow-hidden border border-outline-variant/10" data-reveal>
                <div class="absolute -right-10 -top-10 w-40 h-40 bg-error/5 rounded-full blur-3xl"></div>
                <div class="w-12 h-12 rounded-full bg-error/10 flex items-center justify-center text-error">${icon('sentiment_dissatisfied')}</div>
                ${cardTitle(page.about.problem_title, 'text-on-surface opacity-90')}
                <ul class="space-y-4">${problems.map(item => html`<li class="flex items-start gap-3 text-on-surface-variant font-light">${icon('close', 'text-error mt-0.5')}<span>${item}</span></li>`)}</ul>
            </div>`}
            ${solutions.length > 0 && html`<div class="bg-surface-container-high rounded-2xl p-6 md:p-12 flex flex-col gap-6 relative overflow-hidden shadow-[0px_20px_40px_rgba(0,0,0,0.5)] border border-outline-variant/30" data-reveal>
                <div class="absolute -right-10 -top-10 w-40 h-40 bg-gold/10 rounded-full blur-3xl"></div>
                <div class="w-12 h-12 rounded-full bg-gold/10 flex items-center justify-center text-primary-container">${icon('workspace_premium')}</div>
                ${cardTitle(page.about.solution_title, 'text-primary')}
                <ul class="space-y-4">${solutions.map(item => html`<li class="flex items-start gap-3 text-on-surface font-light">${icon('check_circle', 'text-primary-container mt-0.5')}<span>${highlight(item)}</span></li>`)}</ul>
            </div>`}
        </div>
    </section>`;
}

function renderFinalCta(page) {
    if (!page.whatsapp) return '';
    return html`<section id="cta" class="py-16 bg-surface-container-low border-t border-outline-variant/15 text-center w-full px-container-padding">
        <div class="max-w-[800px] mx-auto flex flex-col gap-6 items-center">
            <h2 class="font-display text-2xl md:text-4xl font-bold text-primary">Pronto para redefinir seu estilo?</h2>
            <p class="text-on-surface-variant font-light max-w-lg">Chame no WhatsApp e combine o melhor dia e horário.</p>
            ${renderWhatsappLink(page, { id: 'cta-final', label: line(page.buttons.cta_footer) || DEFAULT_BUTTON, iconName: 'chat', data: { section: 'general' }, className: `${GOLD_BUTTON} text-sm px-5 sm:px-8 py-4 rounded-xl` })}
        </div>
    </section>`;
}

// Ordem da página. `menu` é o texto do link; seção que não renderiza sai do menu.
const SECTIONS = [
    { id: 'inicio', render: renderHero },
    { id: 'services', menu: 'Serviços', render: renderServices },
    { id: 'reviews', render: renderReviews },
    { id: 'team-section', render: renderTeam },
    { id: 'gallery', menu: 'Galeria', render: renderGallery },
    { id: 'location', menu: 'Localização', render: renderLocation },
    { id: 'about', menu: 'Sobre', render: renderAbout },
    { id: 'cta', render: renderFinalCta }
];

function renderFooter(page) {
    const social = [['Instagram', page.general.instagram_url], ['Facebook', page.general.facebook_url]]
        .map(([label, value]) => [label, safeUrl(text(value))])
        .filter(([, url]) => url);
    const className = `${MENU_LINK} font-semibold py-2`;
    return html`<footer class="bg-background w-full py-12 border-t border-outline-variant/10 mt-auto text-xs">
        <div class="flex flex-col md:flex-row justify-between items-center px-container-padding max-w-[1200px] mx-auto gap-6">
            <div class="flex flex-col items-center md:items-start gap-2">
                ${page.name && html`<p class="font-display font-bold text-primary tracking-wider uppercase text-sm">${page.name}</p>`}
                <p class="text-on-surface-variant font-light text-center md:text-left">© ${new Date().getFullYear()}${page.name && ` ${page.name}`}. Todos os direitos reservados.</p>
            </div>
            <div class="flex flex-wrap justify-center gap-x-6 gap-y-2">
                ${social.map(([label, url]) => html`<a class="${className}" href="${url}" target="_blank" rel="noopener">${label}</a>`)}
                ${renderWhatsappLink(page, { id: 'cta-footer', message: SHORT_MESSAGE, label: 'WhatsApp', data: { section: 'footer' }, className })}
                <a class="${className}" href="/privacidade">Privacidade</a>
            </div>
        </div>
    </footer>`;
}

function renderLightbox(page) {
    if (!page.photos.length) return '';
    return html`<dialog id="lightbox" aria-label="Foto ampliada" class="m-auto p-0 max-w-[92vw] bg-transparent">
        <form method="dialog" class="flex justify-end pb-3"><button aria-label="Fechar foto" class="p-2.5 rounded-full bg-white/10 hover:bg-white/20 text-white">${icon('close')}</button></form>
        <img id="lightbox-img" alt="" class="max-w-full max-h-[75vh] mx-auto rounded-xl object-contain border border-outline-variant/20">
        <p id="lightbox-caption" class="mt-3 text-center font-display font-semibold tracking-wide text-sm md:text-base text-primary text-glow"></p>
    </dialog>`;
}

// Presos ao pé da tela: o aviso de privacidade e o botão do celular. O site.js mostra cada um.
// O espaçador tem a altura do botão, para ele nunca cobrir o fim da página.
function renderDock(page) {
    return html`${page.whatsapp && html`<div class="md:hidden h-[var(--sticky-height)]"></div>`}
    <div id="dock" class="fixed inset-x-0 bottom-0 z-40 pointer-events-none">
        ${page.gtmId && html`<div id="privacy-notice" role="region" aria-label="Aviso de privacidade" hidden class="pointer-events-auto bg-surface-container-high border-t md:border border-outline-variant/30 md:rounded-2xl md:max-w-md md:m-4 shadow-2xl">
            <div class="flex items-center gap-2 px-4 py-2">
                <p class="flex-grow text-xs leading-snug text-on-surface-variant">Usamos cookies para medir visitas e anúncios. <a href="/privacidade" class="${TEXT_LINK}">Saiba mais</a></p>
                <button type="button" data-privacy="decline" class="shrink-0 min-h-[44px] px-2 text-xs font-semibold text-on-surface-variant hover:text-primary">Recusar</button>
                <button type="button" data-privacy="accept" class="shrink-0 min-h-[44px] px-4 rounded-xl text-xs font-bold border dynamic-outline-button">Entendi</button>
            </div>
        </div>`}
        ${page.whatsapp && html`<div id="sticky-bar" hidden class="md:hidden absolute inset-x-0 bottom-0 h-[var(--sticky-height)] pointer-events-auto px-4 pt-3 bg-night/95 border-t border-outline-variant/30">
            ${renderWhatsappLink(page, { id: 'cta-sticky', label: line(page.buttons.nav_reservar) || DEFAULT_BUTTON, iconName: 'chat', data: { section: 'general' }, className: `w-full h-[52px] ${GOLD_BUTTON} text-sm leading-tight px-4 rounded-2xl` })}
        </div>`}
    </div>`;
}

/* ---------- Cabeçalho ---------- */

// Trecho oficial do GTM, sem espera. Só não roda para quem já tocou em "Recusar".
function renderGtm(id) {
    if (!id) return '';
    return `<script>(function(){try{if(localStorage.getItem('barber_privacy_choice')==='recusado')return}catch(e){}
(function(w,d,s,l,i){w[l]=w[l]||[];w[l].push({'gtm.start':
new Date().getTime(),event:'gtm.js'});var f=d.getElementsByTagName(s)[0],
j=d.createElement(s),dl=l!='dataLayer'?'&l='+l:'';j.async=true;j.src=
'https://www.googletagmanager.com/gtm.js?id='+i+dl;f.parentNode.insertBefore(j,f);
})(window,document,'script','dataLayer','${id}');
})()</script>`;
}

function renderFontPreloads() {
    return ['fonts/spacegrotesk-bold.woff2', 'fonts/inter-regular.woff2', 'fonts/inter-bold.woff2']
        .map(file => `<link rel="preload" as="font" type="font/woff2" href="${asset(file)}" crossorigin>`)
        .join('\n');
}

function renderTheme(colors) {
    const hex = name => {
        const digits = /^#?([\da-f]{6}|[\da-f]{3})$/i.exec(text(colors[name]))?.[1];
        if (!digits) return DEFAULT_COLORS[name];
        return `#${digits.length === 3 ? digits.replace(/./g, '$&$&') : digits}`.toLowerCase();
    };
    const rgb = color => [1, 3, 5].map(start => Number.parseInt(color.slice(start, start + 2), 16)).join(', ');
    const variables = Object.keys(DEFAULT_COLORS).map(name => `--dynamic-${name}:${hex(name)}`);
    variables.push(`--dynamic-primary-rgb:${rgb(hex('primary'))}`, `--dynamic-background-rgb:${rgb(hex('background'))}`);
    return `<style>:root{${variables.join(';')}}</style>`;
}

// Troca cada <!-- NOME --> do modelo pelo trecho pronto, sem interpretar "$" do conteúdo.
function fillTemplate(template, parts) {
    return Object.entries(parts).reduce((page, [name, value]) => {
        const marker = `<!-- ${name} -->`;
        if (!page.includes(marker)) throw new Error(`Falta o marcador ${marker} no modelo HTML.`);
        return page.replace(marker, () => String(value));
    }, template);
}

/* ---------- Páginas ---------- */

function renderHomePage(template, config, { demoReviews = [] } = {}) {
    const page = { ...buildPage(config), demoReviews };
    const sections = SECTIONS
        .map(section => ({ ...section, content: section.render(page) }))
        .filter(section => section.content);
    const content = String(html`${renderNav(page, sections.filter(section => section.menu))}
        <main id="conteudo"${attr('data-business', page.name)}>${sections.map(section => section.content)}</main>
        ${renderFooter(page)}
        ${renderLightbox(page)}
        ${renderDock(page)}`);

    return fillTemplate(template, {
        GTM: renderGtm(page.gtmId),
        PRELOAD: `${renderHeroPreload(page)}\n${renderFontPreloads()}`,
        TEMA: renderTheme(page.colors),
        CONTEUDO: `${renderIconSprite(content)}\n${content}`
    });
}

// Só descreve o que o site faz com esta configuração.
function renderPrivacyPage(template, config, { canonical = '', hasCustomScripts = false } = {}) {
    const page = buildPage(config);
    const address = line(page.location.address);
    const topic = (title, ...content) => html`<section class="mt-10">
        <h2 class="font-display text-xl md:text-2xl font-semibold text-primary">${title}</h2>
        ${content.map(item => item && html`<div class="mt-3 text-on-surface-variant leading-relaxed">${item}</div>`)}
    </section>`;
    const choice = html`<p id="privacy-status" role="status" data-js>A medição está permitida neste navegador.</p>
        <div data-js class="flex flex-wrap gap-3 mt-4">
            <button type="button" data-privacy="decline" class="${OUTLINE_BUTTON} min-h-[44px] px-6 text-xs font-bold rounded-xl">Recusar</button>
            <button type="button" data-privacy="accept" class="${OUTLINE_BUTTON} min-h-[44px] px-6 text-xs font-bold rounded-xl">Permitir</button>
        </div>`;

    const content = html`<header class="py-4 border-b border-outline-variant/20">
        <div class="flex justify-between items-center gap-4 px-container-padding max-w-[800px] mx-auto">
            <a href="/" class="flex items-center gap-3">${renderBrand(page)}</a>
            <a href="/" class="${TEXT_LINK} shrink-0 py-2 text-sm">Voltar ao site</a>
        </div>
    </header>
    <main id="conteudo" class="px-container-padding py-14 max-w-[800px] w-full mx-auto">
        <h1 class="font-display text-3xl md:text-5xl font-bold text-primary">Privacidade</h1>
        <p class="mt-6 text-on-surface-variant leading-relaxed">Esta página explica o que o site${page.name && ` de ${page.name}`} faz com dados de quem o visita. Não há cadastro nem formulário: o site não pede nome, telefone nem e-mail.</p>
        ${page.gtmId && topic('Medição de visitas e anúncios',
        'O site carrega o Google Tag Manager, que aciona ferramentas de medição do Google e da Meta, como o Google Analytics e o Pixel da Meta. Elas usam cookies (por exemplo, _ga, _fbp e _fbc) e recebem dados da visita: páginas vistas, aparelho, navegador, endereço IP e toques nos botões do WhatsApp, com o serviço ou o barbeiro escolhido.',
        'Se você chegou por um anúncio ou link de campanha, os códigos do endereço (como utm_source, gclid e fbclid) ficam no seu navegador até a aba ser fechada. Eles mostram qual anúncio trouxe a visita.')}
        ${page.gtmId && topic('Sua escolha',
        'Se você recusar, o Google Tag Manager deixa de ser carregado neste navegador, os cookies de medição deste site são apagados e os toques nos botões não são registrados. A escolha fica guardada no navegador e pode ser mudada aqui.',
        choice)}
        ${hasCustomScripts && topic('Outros códigos', `O site também carrega códigos instalados pela barbearia.${page.gtmId && ' Eles não dependem da escolha acima.'}`)}
        ${page.whatsapp && topic('WhatsApp', 'Os botões de agendamento abrem o WhatsApp com uma mensagem pronta. Nada é enviado até você tocar em enviar. A conversa segue as regras de privacidade do próprio WhatsApp.')}
        ${(page.placesId || resolveMapUrl(page.location.map_iframe)) && topic('Conteúdo do Google', 'O mapa e as avaliações vêm do Google. Quando o mapa e as fotos de quem avaliou são carregados, o Google recebe dados da sua conexão, como o endereço IP.')}
        ${topic('Hospedagem e segurança',
        'O site fica hospedado na Vercel e guarda textos e imagens no Supabase. Esses serviços recebem dados técnicos do acesso, como o endereço IP, para entregar as páginas.',
        page.placesId && 'Para evitar abuso, o site transforma em código o endereço IP de quem consulta as avaliações e usa esse código para limitar a quantidade de consultas. O endereço em si não é gravado.')}
        ${topic('Seus direitos',
        'A Lei Geral de Proteção de Dados (LGPD) garante o direito de pedir acesso, correção ou exclusão dos seus dados pessoais e de tirar dúvidas sobre o uso deles.',
        (page.phone || address) && html`Contato${page.name && ` de ${page.name}`}: ${[page.phone && `WhatsApp ${page.phone}`, address].filter(Boolean).join(' · ')}`)}
        <p class="mt-10 text-xs text-on-surface-variant">Atualizado em 25 de dezembro de 2026.</p>
    </main>`;

    return fillTemplate(template, {
        CABECALHO: html`<title>Privacidade${page.name && ` | ${page.name}`}</title>
            <meta name="robots" content="noindex,follow">${canonical && html`<link rel="canonical" href="${canonical}">`}`,
        TEMA: renderTheme(page.colors),
        CONTEUDO: content
    });
}

// Sem configuração não há o que mostrar, e nada é inventado.
function renderUnavailablePage() {
    return `<!DOCTYPE html>
<html lang="pt-BR">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>Site temporariamente indisponível</title>
<style>body{margin:0;min-height:100vh;display:grid;place-items:center;padding:24px;box-sizing:border-box;background:${DEFAULT_COLORS.background};color:${DEFAULT_COLORS.primary};font:16px/1.6 sans-serif;text-align:center}</style>
</head>
<body><main><h1>Voltamos em instantes</h1><p>O site está temporariamente indisponível. Atualize a página daqui a pouco.</p></main></body>
</html>`;
}

module.exports = {
    VERSIONS,
    renderHomePage,
    renderPrivacyPage,
    renderUnavailablePage
};
