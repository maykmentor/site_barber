// Comportamento da página pública e de /privacidade. Textos, imagens e links do WhatsApp já vêm
// prontos do servidor: sem este arquivo a página continua legível e os botões funcionam.
(() => {
    'use strict';

    const CHOICE_KEY = 'barber_privacy_choice';
    const TRACKING_KEY = 'elegance_barber_tracking';
    const CAMPAIGN_PARAMS = [
        'utm_source', 'utm_medium', 'utm_campaign', 'utm_term', 'utm_content', 'utm_id',
        'fbclid', 'gclid', 'gbraid', 'wbraid', 'gad_source', 'ttclid', 'msclkid'
    ];
    const REVIEW_LIMIT = 180;

    const byId = id => document.getElementById(id);
    const all = selector => [...document.querySelectorAll(selector)];
    const latest = entries => entries[entries.length - 1];

    // Armazenamento bloqueado ou etiqueta com erro nunca atrapalham a página nem o clique.
    function attempt(action) {
        try {
            return action();
        } catch (_error) {
            return undefined;
        }
    }

    /* ---------- Privacidade ---------- */

    const readChoice = () => attempt(() => localStorage.getItem(CHOICE_KEY));
    const isDeclined = () => readChoice() === 'recusado';
    const isGtmLoaded = () => Boolean(document.querySelector('script[src*="googletagmanager.com/gtm.js"]'));

    function forgetTracking() {
        attempt(() => sessionStorage.removeItem(TRACKING_KEY));
        const labels = location.hostname.split('.');
        const domains = ['', ...labels.map((_label, index) => `; domain=${labels.slice(index).join('.')}`)];
        document.cookie.split('; ')
            .map(cookie => cookie.split('=')[0])
            .filter(name => /^_(ga|gid|gat|gcl|fbp|fbc)/.test(name))
            .forEach(name => domains.forEach(domain => {
                document.cookie = `${name}=; path=/; max-age=0${domain}`;
            }));
    }

    function showChoice() {
        const notice = byId('privacy-notice');
        const status = byId('privacy-status');
        if (notice) notice.hidden = Boolean(readChoice());
        if (status) status.textContent = `A medição está ${isDeclined() ? 'recusada' : 'permitida'} neste navegador.`;
    }

    // O GTM que já está rodando só para com a página recarregada.
    function applyChoice() {
        showChoice();
        if (isDeclined() && isGtmLoaded()) location.reload();
    }

    function setupPrivacy() {
        // O Google Analytics regrava o cookie quando a página recarrega depois da recusa.
        if (isDeclined()) forgetTracking();
        showChoice();
        all('[data-privacy]').forEach(button => button.addEventListener('click', () => {
            const declined = button.dataset.privacy === 'decline';
            attempt(() => localStorage.setItem(CHOICE_KEY, declined ? 'recusado' : 'aceito'));
            if (declined) forgetTracking();
            applyChoice();
            byId('privacy-notice')?.setAttribute('hidden', '');
        }));
        // Volta pelo histórico depois de mudar a escolha em /privacidade.
        window.addEventListener('pageshow', event => {
            if (event.persisted) applyChoice();
        });
    }

    /* ---------- Medição ---------- */

    function readCookie(name) {
        const match = document.cookie.match(new RegExp(`(?:^|; )${name}=([^;]*)`));
        return match ? decodeURIComponent(match[1]) : '';
    }

    const readTracking = () => attempt(() => JSON.parse(sessionStorage.getItem(TRACKING_KEY))) || {};

    // Guarda, até a aba fechar, os códigos do anúncio ou link que trouxe a visita.
    function saveCampaign() {
        const params = new URLSearchParams(location.search);
        if (!params.toString() || isDeclined()) return;
        const tracking = readTracking();
        for (const key of params.keys()) {
            if (CAMPAIGN_PARAMS.includes(key) || !tracking[key]) tracking[key] = params.get(key);
        }
        attempt(() => sessionStorage.setItem(TRACKING_KEY, JSON.stringify(tracking)));
    }

    function buildClickEvent(link) {
        const { section, service, category, price, professional } = link.dataset;
        const raw = readTracking();
        for (const name of ['_fbp', '_fbc']) {
            const value = raw[name] || readCookie(name);
            if (value) raw[name] = value;
        }
        const from = name => raw[name] || null;

        return {
            event: 'click_whatsapp',
            conversion: {
                type: 'whatsapp_click',
                section: section || 'general',
                service: service || 'Agendamento Geral',
                service_category: category || 'general',
                price: price && price !== '0' ? price : null,
                professional: professional || null
            },
            business: { name: byId('conteudo')?.dataset.business || null },
            button: {
                id: link.id || null,
                text: link.textContent.trim().replace(/\s+/g, ' '),
                whatsapp_url: link.href
            },
            page: { url: location.href, path: location.pathname, referrer: document.referrer || null },
            tracking: {
                utm: {
                    source: from('utm_source'),
                    medium: from('utm_medium'),
                    campaign: from('utm_campaign'),
                    term: from('utm_term'),
                    content: from('utm_content'),
                    id: from('utm_id')
                },
                google: {
                    gclid: from('gclid'),
                    gbraid: from('gbraid'),
                    wbraid: from('wbraid'),
                    gad_source: from('gad_source')
                },
                meta: { fbclid: from('fbclid'), fbp: from('_fbp'), fbc: from('_fbc') },
                other: { ttclid: from('ttclid'), msclkid: from('msclkid') },
                raw
            },
            visitor: {
                user_agent: navigator.userAgent,
                language: navigator.language || null,
                platform: navigator.platform || null,
                screen: { width: screen.width, height: screen.height }
            }
        };
    }

    // Só avisa o dataLayer; quem abre o WhatsApp é o próprio link, sem espera.
    function setupWhatsappTracking() {
        document.addEventListener('click', event => {
            const link = event.target.closest('.wa-link, a[href*="wa.me"], a[href*="api.whatsapp.com"]');
            if (!link || isDeclined()) return;
            attempt(() => {
                window.dataLayer = window.dataLayer || [];
                window.dataLayer.push(buildClickEvent(link));
            });
        });
    }

    /* ---------- Navegação ---------- */

    function setupNavbar() {
        const navbar = byId('navbar');
        if (!navbar) return;
        const update = () => navbar.classList.toggle('is-scrolled', window.scrollY > 50);
        window.addEventListener('scroll', update, { passive: true });
        update();
    }

    function setupMenu() {
        const menu = byId('menu');
        if (!menu) return;
        document.addEventListener('click', event => {
            if (!event.target.closest('#menu') || event.target.closest('#menu a')) menu.open = false;
        });
        document.addEventListener('keydown', event => {
            if (event.key !== 'Escape' || !menu.open) return;
            menu.open = false;
            menu.querySelector('summary').focus();
        });
    }

    // O botão fixo do celular aparece quando o botão do topo sai da tela; o aviso sobe com ele.
    function setupStickyButton() {
        const bar = byId('sticky-bar');
        const mainButton = byId('cta-hero');
        if (!bar || !mainButton) return;
        new IntersectionObserver(entries => {
            bar.hidden = latest(entries).isIntersecting;
            byId('privacy-notice')?.classList.toggle('is-raised', !bar.hidden);
        }, { rootMargin: '-64px 0px 0px' }).observe(mainButton);
    }

    /* ---------- Conteúdo ---------- */

    function setupReadMore() {
        const buttons = all('[data-more]');
        const target = button => byId(button.getAttribute('aria-controls'));
        const isExpanded = button => button.getAttribute('aria-expanded') === 'true';
        const update = () => buttons.filter(button => !isExpanded(button)).forEach(button => {
            button.hidden = target(button).scrollHeight <= target(button).clientHeight + 1;
        });
        buttons.forEach(button => button.addEventListener('click', () => {
            const expand = !isExpanded(button);
            button.setAttribute('aria-expanded', String(expand));
            button.textContent = expand ? 'Ler menos' : 'Ler mais';
            target(button).classList.toggle('line-clamp-3', !expand);
        }));
        window.addEventListener('resize', update);
        document.fonts?.ready.then(update);
        update();
    }

    function setupGallery() {
        const gallery = byId('gallery-list');
        if (!gallery) return;
        const photos = [...gallery.children];
        const preview = photos.filter(photo => !photo.hasAttribute('data-extra')).length;
        const filters = all('[data-filter]');
        const counter = byId('gallery-counter');
        const more = byId('gallery-more');
        let shown = photos;

        const updateCounter = () => {
            if (!counter) return;
            const center = gallery.scrollLeft + gallery.clientWidth / 2;
            const passed = shown.filter(photo => photo.offsetLeft < center).length;
            counter.textContent = `${Math.max(passed, 1)} / ${shown.length}`;
        };
        const filterBy = category => {
            shown = photos.filter(photo => category === 'all' || photo.dataset.category === category);
            photos.forEach(photo => {
                photo.hidden = !shown.includes(photo);
                photo.toggleAttribute('data-extra', shown.indexOf(photo) >= preview);
            });
            if (more) {
                more.hidden = shown.length <= preview;
                more.firstElementChild.textContent = `Ver todas as fotos (${shown.length})`;
            }
            gallery.scrollLeft = 0;
            updateCounter();
        };

        filters.forEach(button => button.addEventListener('click', () => {
            filters.forEach(other => other.setAttribute('aria-pressed', String(other === button)));
            filterBy(button.dataset.filter);
        }));
        more?.firstElementChild.addEventListener('click', () => {
            shown.forEach(photo => photo.removeAttribute('data-extra'));
            more.hidden = true;
            shown[preview].firstElementChild.focus();
        });
        gallery.addEventListener('scroll', updateCounter, { passive: true });
    }

    // Sem suporte a <dialog>, o link abre a foto normalmente.
    function setupLightbox() {
        const lightbox = byId('lightbox');
        if (!lightbox?.showModal) return;
        const image = byId('lightbox-img');
        document.addEventListener('click', event => {
            const link = event.target.closest('[data-lightbox]');
            if (!link || event.ctrlKey || event.metaKey || event.shiftKey) return;
            event.preventDefault();
            image.src = link.href;
            image.alt = link.querySelector('img').alt;
            byId('lightbox-caption').textContent = link.dataset.caption || '';
            lightbox.showModal();
        });
        lightbox.addEventListener('click', event => {
            if (event.target === lightbox) lightbox.close();
        });
        lightbox.addEventListener('close', () => image.removeAttribute('src'));
    }

    // Só anima o que ainda está abaixo da tela: nada visível some ao carregar.
    function setupReveal() {
        if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) return;
        const observer = new IntersectionObserver(entries => {
            entries.filter(entry => entry.isIntersecting).forEach(({ target }) => {
                target.classList.add('revealed');
                observer.unobserve(target);
            });
        }, { threshold: 0.15, rootMargin: '0px 0px -40px' });
        all('[data-reveal]')
            .filter(element => element.getBoundingClientRect().top > window.innerHeight)
            .forEach(element => {
                element.classList.add('reveal');
                observer.observe(element);
            });
    }

    /* ---------- Avaliações do Google ---------- */

    async function loadReviews() {
        try {
            const response = await fetch('/api/places', { signal: AbortSignal.timeout?.(6000) });
            const { reviews } = response.ok ? await response.json() : {};
            return (reviews || []).filter(review => review.text?.trim());
        } catch (_error) {
            return [];
        }
    }

    function shorten(value) {
        const characters = Array.from(value.trim().replace(/\s+/g, ' '));
        if (characters.length <= REVIEW_LIMIT) return characters.join('');
        const lastSpace = characters.lastIndexOf(' ', REVIEW_LIMIT);
        return `${characters.slice(0, lastSpace > 0 ? lastSpace : REVIEW_LIMIT).join('')}…`;
    }

    function renderReview(review) {
        const card = byId('review-template').content.cloneNode(true);
        const part = name => card.querySelector(`[data-${name}]`);
        const rating = Math.min(Math.max(Math.round(review.rating), 0), 5);
        const initial = Array.from(review.author_name.trim())[0] || '★';

        part('stars').textContent = '★'.repeat(rating) + '☆'.repeat(5 - rating);
        part('stars').setAttribute('aria-label', `Nota ${rating} de 5`);
        part('text').textContent = `“${shorten(review.text)}”`;
        part('name').textContent = review.author_name;
        part('time').textContent = review.relative_time_description;
        if (review.author_url) {
            Object.assign(part('author'), { href: review.author_url, target: '_blank', rel: 'noopener noreferrer' });
        }

        const photo = part('photo');
        photo.textContent = initial;
        if (review.profile_photo_url) {
            const image = Object.assign(new Image(40, 40), { alt: '', loading: 'lazy', referrerPolicy: 'no-referrer' });
            image.addEventListener('error', () => { photo.textContent = initial; });
            image.src = review.profile_photo_url;
            photo.replaceChildren(image);
        }
        return card;
    }

    function setupReviews() {
        const anchor = byId('reviews-anchor');
        if (!anchor) return;
        const nearby = new IntersectionObserver(async entries => {
            if (!latest(entries).isIntersecting) return;
            nearby.disconnect();
            const reviews = await loadReviews();
            if (!reviews.length) return;
            byId('reviews-list').append(...reviews.map(renderReview));
            // Só aparece abaixo da tela, para não empurrar o que a pessoa está lendo.
            const below = new IntersectionObserver(positions => {
                const { boundingClientRect, isIntersecting } = latest(positions);
                if (isIntersecting || boundingClientRect.top < window.innerHeight) return;
                below.disconnect();
                byId('reviews').hidden = false;
            });
            below.observe(anchor);
        }, { rootMargin: '1000px 0px' });
        nearby.observe(anchor);
    }

    // Uma versão antiga do site guardava a configuração inteira no navegador do visitante.
    attempt(() => localStorage.removeItem('elegance_barber_config'));

    [
        saveCampaign, setupPrivacy, setupWhatsappTracking, setupNavbar, setupMenu, setupStickyButton,
        setupReadMore, setupGallery, setupLightbox, setupReveal, setupReviews
    ].forEach(setup => {
        try {
            setup();
        } catch (error) {
            console.error(error);
        }
    });
})();
