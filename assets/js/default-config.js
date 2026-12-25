// MODELO BASE: dados fictícios que aparecem enquanto a barbearia não salvou nada no painel.
// Única fonte do modelo, usada pelo painel (/admin) e pela página pública. Para adaptar uma
// barbearia, use o painel; não coloque dados de cliente real neste arquivo.
(function (root) {
    const DEFAULT_CONFIG = {
      general: {
        name: "Barber Premium",
        whatsapp: "+55 11 99999-9999",
        google_rating: "4.9",
        google_reviews_count: "500",
        logo_url: "",
        logo_url_mobile: "",
        instagram_url: "https://instagram.com/barber_barbershop",
        facebook_url: "https://facebook.com/barber_barbershop"
      },
      colors: {
        background: "#0e0e0e",
        surface: "#131313",
        primary: "#ffc562",
        secondary: "#ff9159"
      },
      hero: {
        title: "Estilo Incomparável para o Homem Moderno",
        subtitle: "A experiência premium de barbearia que você merece. Acabamento impecável, ambiente de alto padrão e profissionais de elite.",
        bg_image: "assets/images/hero-bg.webp",
        bg_image_mobile: "",
        bg_opacity: "25"
      },
      about: {
        section_title: "Sobre & Dores",
        section_subtitle: "Entenda os problemas que eliminamos e o padrão premium que entregamos em cada atendimento.",
        problem_title: "Cansado de cortes genéricos?",
        problems: [
          "Espera interminável em recepções barulhentas.",
          "Falta de atenção aos detalhes e acabamentos apressados.",
          "Profissionais sem especialização em visagismo masculino.",
          "Ambientes desconfortáveis que parecem fábricas de corte."
        ],
        solution_title: "O Padrão Barber",
        solutions: [
          "Atendimento Pontual e Exclusivo: Respeito total à sua agenda.",
          "Visagismo Avançado: Alinhamento com a estrutura do seu rosto.",
          "Lounge de Elite: Café gourmet e cervejas artesanais cortesia.",
          "Navalha clássica & toalha quente: O ritual tradicional em alto nível."
        ]
      },
      services_section: {
        title: "Experiências de Grooming Premium",
        subtitle: "A combinação impecável de técnicas clássicas com o dinamismo do estilo moderno."
      },
      services: [
        {
          name: "Corte Signature",
          desc: "Análise visagista, lavagem capilar revitalizante com shampoo especial, corte preciso (tesoura ou fade) e estilização profissional com pomada de luxo.",
          price: "120"
        },
        {
          name: "Barba Barber",
          desc: "Ritual tradicional de toalha quente com óleos essenciais, massagem facial relaxante, espuma artesanal sob medida, barbear cirúrgico com navalhete clássico e bálsamo refrescante.",
          price: "90"
        },
        {
          name: "Combo Imperial",
          desc: "A experiência suprema em cuidados masculinos. Combina o Corte Signature completo com o ritual clássico da Barba Barber, finalizado com lavagem especial e uma dose do nosso melhor Single Malt.",
          price: "190"
        }
      ],
      gallery: [
        { id: "cortes-0", category: "cortes", img: "assets/images/corte1.webp", img_mobile: "", title: "Corte Signature", desc: "Degradê preciso e finalização impecável." },
        { id: "cortes-1", category: "cortes", img: "assets/images/corte2.webp", img_mobile: "", title: "Ritual da Navalha", desc: "Toalha quente clássica e barbear ultra alinhado." },
        { id: "cortes-2", category: "cortes", img: "assets/images/corte3.webp", img_mobile: "", title: "Lounge Clássico", desc: "Drinks refinados e atendimento com single malt." },
        { id: "cortes-3", category: "cortes", img: "assets/images/corte4.webp", img_mobile: "", title: "Pomadas de Luxo", desc: "Produtos de elite para fixação e saúde dos cabelos." },
        { id: "interno-0", category: "interno", img: "assets/images/interno1.webp", img_mobile: "", title: "Lounge VIP", desc: "Poltronas premium para relaxamento completo." },
        { id: "interno-1", category: "interno", img: "assets/images/interno2.webp", img_mobile: "", title: "Bar Gourmet", desc: "Cafés e destilados selecionados para nossos convidados." },
        { id: "externo-0", category: "externo", img: "assets/images/externo.webp", img_mobile: "", title: "Nossa Fachada", desc: "Presença majestosa com arquitetura moderna e luxuosa." },
        { id: "clientes-0", category: "clientes", img: "assets/images/cliente1.webp", img_mobile: "", title: "Estilo Lifestyle", desc: "Visual esculpido de acordo com a personalidade do cliente." },
        { id: "clientes-1", category: "clientes", img: "assets/images/cliente2.webp", img_mobile: "", title: "Clube Barber", desc: "O ponto de encontro de grandes homens de negócios." },
        { id: "equipe-0", category: "equipe", img: "", img_mobile: "", title: "Bruno Navalha", desc: "Mestre em Cortes Clássicos e Visagismo" },
        { id: "equipe-1", category: "equipe", img: "", img_mobile: "", title: "Lucas Fade", desc: "Especialista em Degradê e Design de Barba" }
      ],
      location: {
        title: "Sofisticação no Coração de São Paulo",
        desc: "Nossa unidade principal está estrategicamente posicionada para sua maior conveniência, com estacionamento privativo e serviço de manobrista gratuito para clientes.",
        city: "São Paulo - SP",
        address: "Av. Paulista, 1000 - Bela Vista, São Paulo - SP",
        hours: "Segunda a Sábado: 09h às 21h",
        directions_url: "",
        map_iframe: "https://www.google.com/maps/embed?pb=!1m18!1m12!1m3!1d3657.1975870002874!2d-46.654316085022175!3d-23.561349884682054!2m3!1f0!2f0!3f0!3m2!1i1024!2i768!4f13.1!3m3!1m2!1s0x94ce59c8da06ab91%3A0xf65cd64d35eb659c!2sAv.%20Paulista%2C%201000%20-%20Bela%20Vista%2C%20S%C3%A3o%20Paulo%20-%20SP%2C%2001310-100!5e0!3m2!1spt-BR!2sbr!4v1684784910394!5m2!1spt-BR!2sbr"
      },
      seo: {
        title: "",
        description: "",
        canonical_url: "",
        social_title: "",
        social_description: "",
        social_image_url: "",
        primary_keyword: "",
        secondary_keywords: []
      },
      robots: {
        txt: "User-agent: *\nAllow: /\nDisallow: /admin\nDisallow: /admin.html\nDisallow: /api/\nAllow: /api/media"
      },
      integrations: {
        gtm_id: "",
        places_key: "",
        places_id: ""
      },
      buttons: {
        nav_reservar: "Reservar Experiência",
        hero_primary: "Reservar Experiência",
        hero_secondary: "Conhecer Serviços",
        serv_0: "Reservar Experiência",
        serv_1: "Reservar Experiência",
        serv_2: "Reservar Experiência",
        loc_directions: "Como Chegar",
        loc_reception: "Falar com Recepção",
        cta_footer: "Agendar Agora via WhatsApp"
      },
      team_section: {
        title: "Mestres da Navalha",
        subtitle: "Profissionais altamente qualificados, especialistas em visagismo e no ritual clássico de barbearia.",
        wa_message_template: "Olá! Gostaria de agendar um horário com o barbeiro {nome}."
      },
      custom_scripts: []
    };

    // Depoimentos de exemplo: só no modelo, nunca em uma barbearia com configuração salva.
    const DEMO_REVIEWS = [
        { author_name: 'Cliente Exemplo 1', rating: 5, relative_time_description: 'exemplo', text: 'Depoimento de exemplo. As avaliações reais do Google entram aqui.' },
        { author_name: 'Cliente Exemplo 2', rating: 5, relative_time_description: 'exemplo', text: 'Configure a chave e o Place ID na aba Integrações do painel.' },
        { author_name: 'Cliente Exemplo 3', rating: 4, relative_time_description: 'exemplo', text: 'Sem avaliações do Google, esta seção não aparece no site da barbearia.' }
    ];

    const template = { DEFAULT_CONFIG, DEMO_REVIEWS };
    if (typeof module === 'object' && module.exports) module.exports = template;
    else root.BARBER_TEMPLATE = template;
})(typeof window === 'undefined' ? globalThis : window);
