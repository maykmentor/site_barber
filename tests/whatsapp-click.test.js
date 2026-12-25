// Botões do WhatsApp: link pronto no servidor e evento click_whatsapp no navegador (assets/js/site.js).
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { test } = require('node:test');
const vm = require('node:vm');

const { renderHomePage } = require('../api/_lib/render-page');

const ROOT = path.join(__dirname, '..');
const HOME = fs.readFileSync(path.join(ROOT, 'index.html'), 'utf8');
const SITE_JS = fs.readFileSync(path.join(ROOT, 'assets/js/site.js'), 'utf8');
const GENERAL_MESSAGE = 'Olá! Gostaria de agendar um horário na barbearia.';
const SHORT_MESSAGE = 'Olá! Gostaria de agendar um horário.';

const PAGE = renderHomePage(HOME, {
    general: { name: 'Barbearia Fictícia', whatsapp: '+55 (00) 90000-0000' },
    buttons: { nav_reservar: 'Agendar agora', serv_0: 'Quero cortar' },
    services: [{ name: 'Corte & Barba', price: '65' }, { name: 'Consulta', price: '' }],
    gallery: [{ id: 'e1', category: 'equipe', title: 'Ana Souza' }, { id: 'e2', category: 'equipe', title: 'Beto "B" Lima' }],
    team_section: { wa_message_template: 'Oi! Quero um horário com {nome}.' },
    location: { address: 'Av. Central, 100' }
});

const decode = value => value.replace(/&(amp|lt|gt|quot|#39);/g, (_match, name) => ({ amp: '&', lt: '<', gt: '>', quot: '"', '#39': "'" })[name]);
const LINKS = [...PAGE.matchAll(/<a ([^>]*\bwa-link\b[^>]*)>([\s\S]*?)<\/a>/g)].map(([, attributes, content]) => {
    const values = Object.fromEntries([...attributes.matchAll(/([\w-]+)="([^"]*)"/g)].map(([, name, value]) => [name, decode(value)]));
    return {
        id: values.id,
        href: values.href,
        textContent: decode(content.replace(/<[^>]+>/g, '')),
        dataset: Object.fromEntries(Object.entries(values).filter(([name]) => name.startsWith('data-')).map(([name, value]) => [name.slice(5), value]))
    };
});
const linkById = id => LINKS.find(link => link.id === id);

function createStorage(initial = {}) {
    const data = new Map(Object.entries(initial));
    return { data, getItem: key => data.get(key) ?? null, setItem: (key, value) => data.set(key, String(value)), removeItem: key => data.delete(key) };
}

// Navegador mínimo: só o que o site.js toca. Rede e temporizador anotam o uso indevido.
function openSite({ search = '', cookies = {}, local = createStorage(), session = createStorage(), dataLayer, gtmLoaded = false } = {}) {
    const listeners = {};
    const misuse = [];
    const reloads = [];
    const privacyButtons = ['decline', 'accept'].map(privacy => ({ dataset: { privacy }, addEventListener(_type, listener) { this.click = listener; } }));
    const listen = (type, listener) => { (listeners[type] ||= []).push(listener); };
    const document = {
        referrer: 'https://www.google.com/',
        get cookie() { return Object.entries(cookies).map(([name, value]) => `${name}=${value}`).join('; '); },
        set cookie(value) { if (value.includes('max-age=0')) delete cookies[value.split('=')[0]]; },
        getElementById: id => (id === 'conteudo' ? { dataset: { business: 'Barbearia Fictícia' } } : null),
        querySelector: () => (gtmLoaded ? {} : null),
        querySelectorAll: selector => (selector === '[data-privacy]' ? privacyButtons : []),
        addEventListener: listen
    };
    const location = {
        search, href: `https://www.example.com/${search}`, pathname: '/', hostname: 'www.example.com', reload: () => reloads.push(1)
    };
    const window = { addEventListener: listen, matchMedia: () => ({ matches: true }), scrollY: 0, innerHeight: 844, ...(dataLayer && { dataLayer }) };
    vm.runInNewContext(SITE_JS, {
        window, document, location, localStorage: local, sessionStorage: session, URLSearchParams,
        navigator: { userAgent: 'Navegador Fictício', language: 'pt-BR', platform: 'Teste', sendBeacon: () => misuse.push('sendBeacon') },
        screen: { width: 390, height: 844 },
        console: { error: error => misuse.push(error) },
        fetch: () => misuse.push('fetch'),
        setTimeout: () => misuse.push('setTimeout')
    });

    return {
        cookies, local, session, misuse, reloads, window,
        choose: privacy => privacyButtons.find(button => button.dataset.privacy === privacy).click(),
        click(link) {
            const event = { prevented: false, preventDefault() { this.prevented = true; }, target: { closest: selector => (selector.includes('.wa-link') ? link : null) } };
            listeners.click.forEach(listener => listener(event));
            return event;
        },
        // Cópia para o contexto do teste: assert compara também o protótipo.
        events: () => JSON.parse(JSON.stringify((window.dataLayer || []).filter(item => item.event === 'click_whatsapp')))
    };
}

test('cada botão é um link wa.me com a mensagem pronta, sem código', () => {
    const messages = Object.fromEntries(LINKS.map(({ id, href }) => {
        const url = new URL(href);
        assert.equal(`${url.origin}${url.pathname}`, 'https://wa.me/5500900000000');
        return [id, url.searchParams.get('text')];
    }));
    assert.deepEqual(messages, {
        'cta-nav': GENERAL_MESSAGE,
        'cta-menu': GENERAL_MESSAGE,
        'cta-hero': GENERAL_MESSAGE,
        'serv-0-btn': 'Olá! Gostaria de agendar o serviço Corte & Barba na barbearia.',
        'serv-1-btn': 'Olá! Gostaria de agendar o serviço Consulta na barbearia.',
        'cta-team-1': 'Oi! Quero um horário com Ana Souza.',
        'cta-team-2': 'Oi! Quero um horário com Beto "B" Lima.',
        'cta-location': SHORT_MESSAGE,
        'cta-final': GENERAL_MESSAGE,
        'cta-footer': SHORT_MESSAGE,
        'cta-sticky': GENERAL_MESSAGE
    });
    assert.equal(linkById('serv-0-btn').textContent, 'Quero cortar');
    assert.equal(linkById('serv-1-btn').textContent, 'Agendar');
    assert.doesNotMatch(PAGE + SITE_JS, /WPP-|senha de atendimento|não apague|webhook|attendance/i);
});

test('o clique envia click_whatsapp com os campos de sempre e o id do botão', () => {
    const site = openSite({ search: '?utm_source=google&utm_campaign=marca&gclid=abc&origem=x', cookies: { _fbp: 'fb.1.2.3' } });
    site.click(linkById('serv-0-btn'));

    assert.deepEqual(site.events(), [{
        event: 'click_whatsapp',
        conversion: { type: 'whatsapp_click', section: 'services', service: 'Corte & Barba', service_category: 'service', price: '65', professional: null },
        business: { name: 'Barbearia Fictícia' },
        button: { id: 'serv-0-btn', text: 'Quero cortar', whatsapp_url: linkById('serv-0-btn').href },
        page: { url: 'https://www.example.com/?utm_source=google&utm_campaign=marca&gclid=abc&origem=x', path: '/', referrer: 'https://www.google.com/' },
        tracking: {
            utm: { source: 'google', medium: null, campaign: 'marca', term: null, content: null, id: null },
            google: { gclid: 'abc', gbraid: null, wbraid: null, gad_source: null },
            meta: { fbclid: null, fbp: 'fb.1.2.3', fbc: null },
            other: { ttclid: null, msclkid: null },
            raw: { utm_source: 'google', utm_campaign: 'marca', gclid: 'abc', origem: 'x', _fbp: 'fb.1.2.3' }
        },
        visitor: { user_agent: 'Navegador Fictício', language: 'pt-BR', platform: 'Teste', screen: { width: 390, height: 844 } }
    }]);
});

test('cada botão envia a própria seção, serviço e profissional', () => {
    const site = openSite();
    LINKS.forEach(link => site.click(link));
    const general = section => [section, 'Agendamento Geral', 'general', null, null];
    assert.deepEqual(Object.fromEntries(site.events().map(({ button, conversion }) => [
        button.id,
        [conversion.section, conversion.service, conversion.service_category, conversion.price, conversion.professional]
    ])), {
        'cta-nav': general('navigation'),
        'cta-menu': general('navigation'),
        'cta-hero': general('general'),
        'serv-0-btn': ['services', 'Corte & Barba', 'service', '65', null],
        'serv-1-btn': ['services', 'Consulta', 'service', null, null],
        'cta-team-1': ['team', 'Agendamento com profissional', 'professional_booking', null, 'Ana Souza'],
        'cta-team-2': ['team', 'Agendamento com profissional', 'professional_booking', null, 'Beto "B" Lima'],
        'cta-location': general('location'),
        'cta-final': general('general'),
        'cta-footer': general('footer'),
        'cta-sticky': general('general')
    });
});

test('o clique não segura a navegação: sem espera, sem rede e à prova de erro', () => {
    const blocked = { getItem() { throw new Error('bloqueado'); }, setItem() { throw new Error('bloqueado'); }, removeItem() { throw new Error('bloqueado'); } };
    const brokenTag = { push() { throw new Error('etiqueta com erro'); }, filter: () => [] };
    for (const options of [{}, { search: '?gclid=1', local: blocked, session: blocked }, { dataLayer: brokenTag }]) {
        const site = openSite(options);
        assert.equal(site.click(linkById('cta-hero')).prevented, false);
        assert.deepEqual(site.misuse, []);
    }
});

test('a campanha da primeira visita segue valendo até a aba fechar', () => {
    const { session } = openSite({ search: '?gclid=primeiro&utm_source=google' });
    const nextPage = openSite({ session });
    nextPage.click(linkById('cta-final'));
    assert.equal(nextPage.events()[0].tracking.google.gclid, 'primeiro');
    assert.equal(nextPage.events()[0].tracking.utm.source, 'google');
});

test('recusar apaga os dados de medição e para o GTM; o WhatsApp continua abrindo', () => {
    const site = openSite({ search: '?gclid=abc', cookies: { _ga: '1', _ga_X: '2', _fbp: '3', outro: '4' }, gtmLoaded: true });
    site.choose('decline');
    assert.equal(site.local.getItem('barber_privacy_choice'), 'recusado');
    assert.deepEqual(Object.keys(site.cookies), ['outro']);
    assert.equal(site.session.data.size, 0);
    assert.equal(site.reloads.length, 1);
    assert.equal(site.click(linkById('cta-hero')).prevented, false);
    assert.deepEqual(site.events(), []);

    const nextVisit = openSite({ search: '?gclid=outro', local: site.local });
    nextVisit.click(linkById('cta-hero'));
    assert.deepEqual(nextVisit.events(), []);
    assert.equal(nextVisit.session.data.size, 0);

    nextVisit.choose('accept');
    nextVisit.click(linkById('cta-hero'));
    assert.equal(nextVisit.events().length, 1);
});

test('a configuração antiga guardada no navegador do visitante é apagada', () => {
    const local = createStorage({ elegance_barber_config: '{}', outra: '1' });
    openSite({ local });
    assert.deepEqual([...local.data.keys()], ['outra']);
});
