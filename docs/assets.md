# Página pública: onde mexer, CSS, ícones, fontes e imagens

Rode os comandos na raiz do projeto. No fim, `node --test tests/render-page.test.js` confere se ficou tudo em dia.

## Onde fica cada coisa

| O quê | Onde |
|---|---|
| Ordem das seções | lista `SECTIONS`, no fim de `api/_lib/render-page.js` |
| HTML de cada seção | funções `render…` do mesmo arquivo |
| `<head>` da página | `index.html`; o servidor troca os marcadores `GTM`, `PRELOAD`, `TEMA` e `CONTEUDO` |
| Cache, erro do banco e modelo base | `api/page.js` |
| Menu, galeria, avaliações, evento do WhatsApp e aviso de privacidade | `assets/js/site.js` |
| Dados fictícios do modelo | `assets/js/default-config.js` |
| Cores, espaços e estilos próprios | `tailwind.config.js` e `assets/css/styles.css` |

O que a página mostra em cada caso:

- **Nada salvo no banco:** modelo completo, fora do Google (`noindex`).
- **Com configuração salva:** só o que foi salvo. Campo vazio some da página.
- **Erro ou demora do banco:** última cópia boa ou página de indisponível. Nunca o modelo.

## O que mantém a página rápida

- O GTM é o primeiro script do `<head>` e os scripts personalizados entram antes do `</body>`, como foram salvos. Nada os adia: não use `defer`, `setTimeout`, `load` nem espera por clique ou consentimento.
- O servidor embute o CSS no HTML. Se o arquivo faltar, a página volta a usar o `<link>`.
- Só a imagem do topo tem prioridade. As outras usam `loading="lazy"`, com largura e altura.
- `content-visibility: auto` no mapa e na galeria do celular segura o download até eles chegarem perto da tela. Sem isso, a primeira carga foi de 295 KB para 571 KB na medição.
- Meça a velocidade com o computador livre. Com a suíte de testes rodando ao lado, o LCP da mesma página foi de 0,95 s para até 3,7 s.

## Mudou uma classe ou o CSS

Vale para `index.html`, `privacidade.html`, `admin.html`, `api/_lib/render-page.js` e `assets/js/site.js`. Compile e depois atualize o `?v=`:

```
npx --yes tailwindcss@3.4.17 -c tailwind.config.js -i assets/css/styles.css -o assets/css/app-compiled.min.css --minify
```

- Cor com transparência: use `gold` (a principal) e `night` (o fundo), como em `bg-gold/10`. `primary-container/10` não funciona, porque essa cor é uma variável.
- Se `api/_lib/` mudar de pasta, corrija o caminho em `content`, no `tailwind.config.js`. Sem isso, a próxima compilação apaga as classes da página.

## `?v=` dos arquivos

O navegador guarda por um ano os arquivos de `assets/` pedidos com `?v=`. Por isso, conteúdo novo exige `?v=` novo. O teste mostra o valor certo e onde trocar:

```
node --test tests/render-page.test.js
```

Siga esta ordem, porque um arquivo cita o outro:

1. Fontes: `?v=` em `assets/css/styles.css` e em `VERSIONS` (`api/_lib/render-page.js`). Depois, compile o CSS.
2. Imagens: `VERSIONS`.
3. CSS e `site.js`: `index.html`, `privacidade.html` e `admin.html`.

## Ícones

**Página pública:** são SVG, em `ICONS` (`api/_lib/render-page.js`). Ela não baixa a fonte de ícones.

**Painel:** usa uma fonte só com os ícones abaixo. Se aparecer o nome escrito no lugar do desenho, o ícone não está nela.

Em uso no painel: `add` `badge` `chat` `check_circle` `code` `content_cut` `delete` `download` `fact_check` `image` `info` `logout` `map` `open_in_new` `palette` `photo_library` `restart_alt` `sentiment_dissatisfied` `settings` `smart_toy` `sync` `sync_alt` `travel_explore` `upload` `visibility` `vpn_key` `workspace_premium`

Folga, pronta para usar: `account_circle` `add_photo_alternate` `arrow_back` `arrow_downward` `arrow_forward` `arrow_upward` `bar_chart` `block` `bolt` `calendar_month` `call` `campaign` `cancel` `check` `chevron_left` `chevron_right` `close` `content_copy` `content_paste` `crop` `database` `diamond` `directions` `drag_indicator` `edit` `error` `event_available` `expand_less` `expand_more` `extension` `face` `favorite` `filter_alt` `group` `groups` `help` `history` `home` `hourglass_empty` `html` `javascript` `key` `language` `lightbulb` `link` `link_off` `local_offer` `location_on` `lock` `login` `mail` `menu` `monitoring` `more_vert` `notifications` `payments` `person` `phone_iphone` `photo_camera` `play_arrow` `policy` `public` `redo` `refresh` `remove` `reply` `save` `schedule` `search` `send` `share` `shield` `shopping_cart` `spa` `star` `store` `storefront` `swap_vert` `task_alt` `terminal` `thumb_up` `toggle_off` `toggle_on` `tune` `undo` `verified` `verified_user` `visibility_off` `warning` `web`

Para acrescentar um ícone, recupere a fonte completa do histórico, some o nome à lista de `--glyphs`, gere e apague o `.ttf`:

```
pip install fonttools brotli
git restore --source=e93a300 assets/fonts/material-symbols-outlined.ttf
python -m fontTools.subset assets/fonts/material-symbols-outlined.ttf --unicodes=30-39,5F,61-7A --no-layout-closure --layout-features=rlig,liga --no-hinting --flavor=woff2 --output-file=assets/fonts/material-symbols-outlined.woff2 --glyphs=account_circle,add,add_photo_alternate,arrow_back,arrow_downward,arrow_forward,arrow_upward,badge,bar_chart,block,bolt,calendar_month,call,campaign,cancel,chat,check,check_circle,chevron_left,chevron_right,close,code,content_copy,content_cut,content_paste,crop,database,delete,diamond,directions,download,drag_indicator,edit,error,event_available,expand_less,expand_more,extension,face,fact_check,favorite,filter_alt,group,groups,help,history,home,hourglass_empty,html,image,info,javascript,key,language,lightbulb,link,link_off,lock,login,logout,mail,map,menu,mobile_3,monitoring,more_vert,notifications,open_in_new,palette,payments,person,photo_camera,photo_library,place,play_arrow,policy,public,redo,refresh,remove,reply,restart_alt,save,schedule,search,sell,send,sentiment_dissatisfied,settings,share,shield,shopping_cart,smart_toy,spa,star,store,storefront,swap_vert,sync,sync_alt,task_alt,terminal,thumb_up,toggle_off,toggle_on,travel_explore,tune,undo,upload,verified,verified_user,visibility,visibility_off,vpn_key,warning,web,workspace_premium
```

Três nomes são apelidos e entram no comando pelo nome do desenho: `local_offer` é `sell`, `location_on` é `place` e `phone_iphone` é `mobile_3`.

## Fontes de texto

Inter e Space Grotesk trazem só o alfabeto latino. Os `.ttf` originais também estão no commit `e93a300`. O comando é o mesmo para as três, trocando o nome:

```
python -m fontTools.subset assets/fonts/inter-regular.ttf --layout-features=kern,liga,calt,ccmp,locl,mark,mkmk,rlig --no-hinting --flavor=woff2 --output-file=assets/fonts/inter-regular.woff2 --unicodes=U+0020-007E,U+00A0-00FF,U+0131,U+0152-0153,U+02BB-02BC,U+02C6,U+02DA,U+02DC,U+0300-0304,U+0306-0308,U+030A,U+030C,U+0327,U+2000-200B,U+2010-2015,U+2018-201E,U+2020-2022,U+2026,U+202F,U+2030,U+2032-2033,U+2039-203A,U+2044,U+20AC,U+2116,U+2122,U+2190-2193,U+2212,U+2215,U+00D7,U+FEFF,U+FFFD,U+2605-2606
```

As fontes "Reserva" em `styles.css` são as do aparelho, ajustadas às medidas das originais. Elas evitam que o texto se mexa quando a fonte certa chega.

## Imagens do modelo

Cada foto de `assets/images/` tem duas versões quadradas: `nome.webp` (1024 px) e `nome-640.webp` (640 px, para o celular). O navegador escolhe. Para trocar uma:

```
python -c "from PIL import Image; f = Image.open('foto.png').convert('RGB'); f.resize((1024, 1024), 1).save('assets/images/corte1.webp', quality=76, method=6); f.resize((640, 640), 1).save('assets/images/corte1-640.webp', quality=74, method=6)"
```

Depois, atualize o `?v=` em `VERSIONS`. As fotos de cada barbearia não entram aqui: sobem pelo painel.
