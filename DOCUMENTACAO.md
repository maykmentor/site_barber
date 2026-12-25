# Documentação do projeto: site de barbearia (modelo base)

Modelo base de site para barbearias, com dados fictícios. Cada barbearia é adaptada pelo painel (`/admin`), sem mexer no código. O mesmo código atende vários clientes: cada projeto na Vercel aponta para a própria linha no banco.

Este repositório pode ser público. **Nunca escreva aqui senha, hash, chave, token ou dado de cliente.**

## 1. Como funciona

```txt
Visitante ──> CDN da Vercel ──> api/page.js ──> Supabase (tabela configuracoes)
                                     └─ HTML pronto: textos, preços, links, cores, SEO, GTM e scripts

Painel (/admin) ──> api/admin-login ──> api/admin-config (lê) / api/save-config (grava)
                                     └─ api/upload-image ──> Supabase Storage (bucket site-media)
```

- **Página pública:** sai pronta do servidor. O visitante não baixa a configuração nem vê tela de carregamento. Funciona mesmo com JavaScript desligado.
- **Cache:** a CDN guarda a página por 60 segundos e depois entrega a cópia pronta enquanto gera a nova. Uma mudança no painel aparece em cerca de 1 minuto, às vezes só na segunda visita.
- **Região:** as funções rodam em São Paulo (`gru1`, em `vercel.json`), a mesma do Supabase (`sa-east-1`).

### O que a página mostra

| Situação | Resultado |
| --- | --- |
| Nada salvo no banco, ou Supabase não configurado | Modelo completo de `assets/js/default-config.js`, com `noindex` |
| Configuração salva | Só os dados salvos. Campo vazio esconde o trecho |
| Banco com erro ou lento | Última cópia boa ou página de indisponível, nunca os dados fictícios |

Atenção: se a linha for apagada do banco ou a chave perder a permissão de leitura, o resultado é igual ao de "nada salvo" e o modelo aparece.

## 2. Adaptar para uma nova barbearia

1. Crie um projeto na Vercel ligado a este repositório.
2. Configure as variáveis da seção 6, com um `SUPABASE_CONFIG_ID` exclusivo e uma senha própria.
3. Publique. O site abre com o modelo fictício, fora do Google.
4. Entre em `/admin`, troque todos os textos, preços, fotos, WhatsApp, endereço e mapa, e salve.
5. Preencha as abas SEO e Integrações (GTM, chave e Place ID do Google).
6. Confira no celular o botão do WhatsApp, o mapa e as avaliações.

O WhatsApp deve ter DDI, DDD e o 9 do celular (ex.: `+55 11 99999-9999`). O painel avisa quando o número parece incompleto.

## 3. Arquivos

| Caminho | Função |
| --- | --- |
| `index.html`, `privacidade.html` | Estrutura das páginas públicas, preenchida por `api/_lib/render-page.js` |
| `admin.html` | Painel |
| `assets/js/default-config.js` | Única fonte do modelo fictício, usada pelo painel e pelo site |
| `api/page.js` | Página pública e `/privacidade` |
| `api/admin-login.js` | Login e sessão de 8 horas |
| `api/get-config.js` | Configuração pública sem segredos; também atende `/api/admin-config`, com sessão |
| `api/save-config.js` | Valida e grava a configuração |
| `api/upload-social-image.js` | Imagem social; também atende `/api/upload-image` |
| `api/media.js` | Entrega fotos antigas que ainda estão dentro do banco |
| `api/places.js` | Avaliações do Google |
| `api/robots.js`, `api/sitemap.js`, `api/validate-robots.js` | SEO técnico |
| `api/_lib/` | Código compartilhado das funções |
| `supabase_rate_limits.sql` | Limite de tentativas compartilhado entre instâncias |
| `tests/` | Testes e servidor local simulado |
| `docs/assets.md` | Como recompilar o CSS, as fontes e as imagens |

## 4. Painel

- **Salvar** só é liberado depois de carregar os dados da nuvem. Se outra aba ou pessoa salvou antes, o painel avisa e não grava por cima.
- **Fotos** são reduzidas no navegador e enviadas ao Storage. A configuração guarda só o endereço.
- **Chave do Google** nunca volta para a tela. Campo vazio mantém a chave salva; a caixa "Apagar a chave salva" remove.
- **Backup:** exportar traz a última versão salva, sem a chave do Google. Ao importar, o que não está no arquivo é mantido, e o painel avisa se o GTM ou os scripts mudam.
- **Resetar** só preenche a tela com o modelo. Integrações, SEO, robots.txt e scripts são mantidos.

### Scripts do Site

Aba para pixels, chats e outros códigos. Eles entram antes do `</body>` do site público, na ordem da lista, exatamente como foram salvos e sem adiamento. Nunca entram no painel nem na configuração pública.

- Limite: 20 scripts e 100 KB no total.
- O código precisa incluir a tag, como `<script>`. `</body>`, `</html>` e tags sem fechamento são recusados.
- Um script tem acesso total à página. Use só fornecedores confiáveis e abra o site em aba separada do painel.

## 5. Integrações

- **Google Tag Manager:** entra no `<head>`, assíncrono e sem espera. Se o visitante clicar em "Recusar" no aviso de privacidade, não carrega nas próximas visitas.
- **WhatsApp:** cada botão é um link comum para `wa.me`, com a mensagem pronta. O clique envia `click_whatsapp` ao `dataLayer`, com `conversion`, `business`, `button` (com `id`), `page`, `tracking` (UTMs, `gclid`, `fbclid` e outros) e `visitor`. O antigo webhook e o código aleatório na mensagem foram removidos.
- **Avaliações do Google:** só reais, buscadas pelo servidor. Sem avaliações com texto, a seção não aparece.

## 6. Variáveis na Vercel

| Variável | Uso |
| --- | --- |
| `SUPABASE_URL` | Endereço do projeto |
| `SUPABASE_SERVICE_ROLE_KEY` | Leitura, gravação e envio de fotos, só no servidor |
| `SUPABASE_CONFIG_ID` | Linha da barbearia na tabela `configuracoes`; exclusiva por cliente |
| `ADMIN_PASSWORD_HASH` | Hash da senha do painel, gerado por `node scripts/gerar-hash-senha.js` |
| `ADMIN_SESSION_SECRET` | Texto longo e aleatório que assina as sessões |
| `GOOGLE_PLACES_API_KEY` | Opcional; tem prioridade sobre a chave salva no painel |

Use uma senha diferente por cliente, com 12 caracteres ou mais. Variável alterada só vale em um deploy novo.

## 7. Banco

- `configuracoes`: uma linha por barbearia, com a configuração em `dados`.
- `supabase_rate_limits.sql`: aplicar uma vez no SQL Editor. Sem ele, o limite de login funciona, mas conta separado em cada instância da função.
- `attendance_passwords`: tabela da versão anterior, sem uso.

## 8. Testar e publicar

```bash
node --test                                  # testes
node tests/support/local-server.js 4310      # site e painel com dados simulados
```

O servidor local simula Supabase e Google em memória. A senha fictícia aparece no terminal. Não use `vercel dev` com variáveis de produção para testar: ele grava no banco real.

A publicação é por commit e push. Os projetos da Vercel estão ligados a um fork deste repositório: o push em `main` só vai ao ar quando o fork é sincronizado (**Sync fork**, no GitHub), e aí publica em **todos** os projetos de uma vez. Depois de publicar uma versão com mudança no painel, entre e salve uma vez.
