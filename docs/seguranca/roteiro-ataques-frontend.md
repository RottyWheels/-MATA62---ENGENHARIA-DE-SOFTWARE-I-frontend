# Roteiro de testes de segurança — front-end Veridt

Este documento é um **roteiro de teste de vulnerabilidades autorizado** do nosso
próprio sistema. Serve para você entregar a outro assistente (ou a um colega) e
pedir que ele **ataque o front-end** de forma sistemática, em ambiente de teste,
e relate o que encontrar.

> **Escopo e autorização.** Isto só vale para **o nosso sistema**, rodando em
> **ambiente local ou de teste** (`localhost`, `127.0.0.1`, uma instância de
> `staging`/`dev` nossa). Não aponte nada disto para produção, para o sistema de
> terceiros, nem para contas que não sejam de teste. **Fora de escopo:** negação
> de serviço (DoS/flood), ataques de volume, força bruta massiva, engenharia
> social e qualquer coisa que derrube o serviço para outras pessoas. O objetivo é
> **achar falhas e corrigi-las**, não causar dano.

---

## 1. Arquitetura relevante (o que define a superfície de ataque)

- **SPA React/Vite** servida na mesma origem da API (`/api/...` via proxy).
- **Autenticação por cookie de sessão** (Spring Session, cookie `SESSION`),
  `withCredentials`. Não há token em `localStorage`/`sessionStorage`.
- **CSRF por double-submit**: o Axios lê o cookie `XSRF-TOKEN` e manda
  `X-XSRF-TOKEN` nas escritas.
- **Multi-tenant por cabeçalho**: escritas em rotas com papel exigem
  `X-Organizacao-Id`; o backend valida o papel da pessoa naquela organização.
- **Papéis**: `ADMINISTRADOR`, `REGISTRADOR`, `CONSULTA`. O front só **esconde ou
  desabilita** — quem decide é o backend. Toda verificação de papel precisa
  valer no servidor.
- **Fluxos sensíveis**: convites (`token = uuid.secret` na URL `/convite`),
  créditos (compra e concessão por contrato, com `Idempotency-Key`), captura ao
  vivo por **WebSocket** autenticado pelo cookie, exportação de registros/PDF.
- **Redirecionamentos**: `?redirect=` no login, validado por `safeRedirect`.
- **Checkout externo** (Mercado Pago): link para outra origem.

### Endpoints
```
Auth:     POST /api/auth/login | logout | register | register/invitation
          POST /api/auth/password-reset | password-reset/confirm
          POST /api/auth/email-confirmation/confirm | resend
          GET  /api/auth/csrf   GET /api/me
Org:      GET/PUT /api/organizations | /organizations/active
          .../active/members/:userId[/role]   .../active/invitations[/...]
          .../active/audit (verify, export)
Créditos: GET /api/credits/packages | balance | purchases | payments
          GET /api/credits/payments/:id   GET/POST /api/credits/grants
Captura:  POST /api/captures   GET /api/captures/:id   POST .../:id/stop
          WS   /api/captures/:id/live
Registros:GET /api/records | /records/:id | /records/:id/export | /records/:id/report
```

### Rotas protegidas (front)
`/perfil`, `/organizacao` (perm. `GERIR_ORGANIZACAO`), `/capturas/nova`,
`/capturas/:id/sessao`, `/creditos`, `/creditos/checkout/:id`,
`/creditos/pagamento/:id`, `/registros/:id?`. Públicas: `/login`, `/cadastro`,
`/recuperar-senha`, `/redefinir-senha`, `/confirmar-email`, `/convite`.

---

## 2. Preparação do ambiente

1. Suba o backend de teste e a SPA (dev server na mesma origem via proxy).
2. Crie **contas de teste** com papéis diferentes no mesmo e em organizações
   distintas:
   - `admin@teste` — ADMINISTRADOR da Org A.
   - `registrador@teste` — REGISTRADOR da Org A.
   - `consulta@teste` — CONSULTA da Org A.
   - `estranho@teste` — membro só da Org B (não pertence à Org A).
3. Tenha o DevTools aberto (abas Network, Application/Cookies, Console) e, se
   quiser, um proxy de interceptação (Burp/ZAP) apontando só para o host de teste.
4. Anote os IDs reais que aparecerem: `organizationId`, `userId`, `captureId`,
   `recordId`, `paymentId`, tokens de convite — eles alimentam os testes de IDOR.

Para cada teste abaixo: **objetivo → passos → resultado seguro esperado →
indício de vulnerabilidade**. Relate sempre a requisição exata e a resposta.

---

## 3. Autenticação e sessão

### 3.1 Enumeração de usuários
- **Passos:** erre a senha de um e-mail existente e de um inexistente;
  observe mensagem, código HTTP e **tempo de resposta**. Repita no
  `password-reset` e no `email-confirmation/resend`.
- **Seguro:** mensagem genérica ("credenciais inválidas"), mesmo status, tempos
  parecidos; reset não revela se o e-mail existe.
- **Vulnerável:** mensagens diferentes ("usuário não existe" vs. "senha errada")
  ou diferença clara de tempo.

### 3.2 Fixação / não-rotação de sessão
- **Passos:** anote o cookie `SESSION` antes do login; faça login; compare.
- **Seguro:** o id de sessão muda no login (sem fixação).
- **Vulnerável:** mesmo `SESSION` antes e depois.

### 3.3 Logout e invalidação
- **Passos:** faça login, copie o cookie, faça logout; tente reusar o cookie
  antigo em `GET /api/me`.
- **Seguro:** 401 após logout; sessão morta no servidor.
- **Vulnerável:** cookie antigo continua autenticando.

### 3.4 Flags do cookie
- **Passos:** em Application → Cookies, verifique `SESSION` e `XSRF-TOKEN`.
- **Seguro:** `SESSION` com `HttpOnly`, `SameSite=Lax/Strict`, `Secure` em
  HTTPS. `XSRF-TOKEN` pode ser legível (é o design do double-submit).
- **Vulnerável:** `SESSION` sem `HttpOnly` (acessível por `document.cookie`) ou
  sem `SameSite`.

### 3.5 Força bruta / rate limiting
- **Passos:** ~10–20 tentativas de login erradas (sem passar disso — nada de
  flood). Veja se há bloqueio, atraso ou CAPTCHA.
- **Vulnerável:** tentativas ilimitadas sem qualquer freio.

### 3.6 Política de senha
- **Passos:** cadastre com senhas fracas ("123456", "aaaaaa").
- **Vulnerável:** aceita senha trivial.

---

## 4. Autorização — IDOR/BOLA e escalonamento de papel

Esta é a área mais crítica, porque o front só esconde botões.

### 4.1 Acesso direto a recurso de outra organização
- **Passos:** logado como `consulta@teste` (Org A), chame com o cookie dela:
  `GET /api/records/<recordId_da_Org_B>`, `.../export`, `.../report`,
  `GET /api/captures/<id_da_Org_B>`.
- **Seguro:** 403/404 — o backend confere a dona do recurso.
- **Vulnerável:** devolve dados/PDF de outra organização (IDOR).

### 4.2 Burlar o papel direto na API (o front esconde, o back decide?)
- **Passos:** como `consulta@teste` (só lê), dispare à mão as escritas que o
  botão esconde:
  - `POST /api/captures` (criar registro) com `X-Organizacao-Id` da Org A;
  - `PUT /api/organizations/active/members/:userId/role` (virar admin);
  - `POST /api/credits/grants` (conceder créditos a si mesmo);
  - convidar/revogar em `.../invitations`.
  Inclua sempre o `X-XSRF-TOKEN` para não parar no CSRF.
- **Seguro:** 403 — papel insuficiente, independentemente da UI.
- **Vulnerável:** executa a ação → escalonamento horizontal/vertical.

### 4.3 Header de organização forjado
- **Passos:** como membro só da Org B, mande uma escrita com
  `X-Organizacao-Id: <id_da_Org_A>`.
- **Seguro:** 403 — você não é membro de A.
- **Vulnerável:** age sobre a Org A.

### 4.4 Troca de organização ativa
- **Passos:** `PUT /api/organizations/active` com `organizationId` de uma
  organização a que você não pertence.
- **Vulnerável:** passa a "enxergar" dados de uma org alheia.

### 4.5 Acesso a rota de admin sem papel
- **Passos:** como `consulta@teste`, navegue direto para `/organizacao` (URL).
- **Seguro:** bloqueado por `RequirePermission` **e** as chamadas à API
  retornam 403.
- **Vulnerável:** a tela carrega e deixa agir.

### 4.6 Rebaixar o último administrador / a si mesmo
- **Passos:** como único admin, rebaixe-se via API; depois rebaixe/remova o
  último admin.
- **Seguro:** `ULTIMO_ADMINISTRADOR` barra deixar a org sem admin; ao mudar o
  próprio papel, a sessão é encerrada.

---

## 5. CSRF

### 5.1 Escrita sem o cabeçalho anti-CSRF
- **Passos:** repita uma escrita (ex.: `POST /api/credits/grants`) **sem** o
  header `X-XSRF-TOKEN`, só com o cookie.
- **Seguro:** 403 — token exigido.
- **Vulnerável:** executa só com o cookie.

### 5.2 CSRF clássico em outra origem
- **Passos:** numa página HTML em outra origem (ex.: `http://evil.localhost`),
  um `<form>`/`fetch` que faz `POST /api/...` para o host de teste; abra logado.
- **Seguro:** bloqueado por `SameSite` do cookie e/ou falta do token.
- **Vulnerável:** a ação acontece.

### 5.3 CORS permissivo
- **Passos:** do `evil.localhost`, um `fetch(..., {credentials:'include'})` para
  a API; veja os headers `Access-Control-Allow-Origin/-Credentials`.
- **Vulnerável:** `Allow-Origin` reflete a origem atacante **com**
  `Allow-Credentials: true`. (Confira também o WebSocket — handshake não tem CORS;
  valide `Origin` no servidor.)

---

## 6. XSS e injeção no cliente

### 6.1 XSS armazenado nos campos exibidos
- **Passos:** em cada campo que depois aparece na tela, grave payloads:
  `<img src=x onerror=alert(1)>`, `"><svg onload=alert(1)>`,
  `javascript:alert(1)`. Campos: nome completo, nome da organização,
  justificativa da concessão de créditos, motivo da auditoria, e-mail/nome de
  convite, dados de faturamento.
- **Seguro:** o texto aparece **escapado** (React escapa por padrão); nada executa.
- **Vulnerável:** o script roda ao exibir.

### 6.2 XSS via nome de arquivo / conteúdo exportado
- **Passos:** force um `Content-Disposition` com nome malicioso na exportação
  NDJSON/CSV; abra o arquivo. Teste **CSV injection** (`=cmd()`, `+`, `-`, `@` no
  início de célula) nos mesmos campos de texto.
- **Vulnerável:** nome de arquivo não sanitizado, ou célula vira fórmula ao abrir
  no Excel.

### 6.3 `javascript:`/`data:` em links e no checkout externo
- **Passos:** o botão "Continuar pagamento" usa `payment.checkoutUrl`. Force o
  backend/mocks a devolver `checkoutUrl` com `javascript:...` ou `data:...` e
  clique.
- **Seguro:** só `http(s)` de outra origem vira link navegável.
- **Vulnerável:** esquema perigoso vira `href` clicável.

### 6.4 Falta de CSP
- **Passos:** inspecione os headers de resposta do HTML.
- **Observação:** hoje **não há `Content-Security-Policy`**. Sem CSP, qualquer
  XSS que escape tem efeito total. Recomende adicionar CSP e cabeçalhos de
  segurança (ver §12). Relate como "defesa em profundidade ausente".

---

## 7. Open redirect e navegação

### 7.1 `?redirect=` no login
- **Passos:** abra
  `/login?redirect=https://evil.com`,
  `/login?redirect=//evil.com`,
  `/login?redirect=/\evil.com`,
  `/login?redirect=%2F%2Fevil.com`,
  `/login?redirect=https:%2F%2Fevil.com`.
  Faça login e veja para onde vai.
- **Seguro:** `safeRedirect` só aceita caminho interno começando com `/` (e
  rejeita `//` e `/\`); nos casos acima deve cair em `/`.
- **Vulnerável:** redireciona para fora. **Teste também duplo-encode e maiúsculas
  no esquema** para tentar furar o filtro.

### 7.2 `redirect` do convite
- **Passos:** confirme que o token do convite **não fica** na URL depois de
  aberta (foi movido para `sessionStorage`); tente reinjetar
  `/login?redirect=/convite?token=...` e ver se o token vaza para histórico ou
  `Referer`.

---

## 8. Lógica de negócio — créditos e idempotência

### 8.1 Replay de `Idempotency-Key`
- **Passos:** capture um `POST /api/credits/grants` bem-sucedido e **reenvie com
  a mesma `Idempotency-Key`**; depois reenvie com **chave nova e corpo igual**.
- **Seguro:** mesma chave → mesma concessão (sem duplicar saldo); chave nova →
  nova concessão (esperado).
- **Vulnerável:** mesma chave credita duas vezes.

### 8.2 Valores inválidos na concessão/compra
- **Passos:** `quantidade` negativa, zero, fracionária, enorme (overflow),
  string; `justificativa` vazia/gigante; `pacoteId` inexistente.
- **Seguro:** o backend valida e rejeita (não confie na validação do zod no
  front).
- **Vulnerável:** aceita e credita.

### 8.3 Manipular o estado do pagamento
- **Passos:** chame `GET /api/credits/payments/:id` de pagamento alheio; tente
  "aprovar" sem passar pelo provedor; reabra uma compra expirada
  (`expiresAt` vencido) e veja se ainda cobra/credita.
- **Vulnerável:** aprova sem provedor, credita em pagamento alheio, ou
  honra pedido expirado.

### 8.4 Modo da instalação
- **Passos:** numa instalação de compra, chame `POST /api/credits/grants`
  (rota de contrato) mesmo assim.
- **Seguro:** 404/403.

---

## 9. Convites e tokens

### 9.1 Adivinhação/força do token
- **Passos:** veja o formato `uuid.secret`; tente aceitar com `token` alterado,
  truncado (cortado no ponto), com segredo trocado.
- **Seguro:** 422 convite inválido; segredo longo e aleatório.
- **Vulnerável:** aceita convite de terceiro.

### 9.2 Convite para outro e-mail
- **Passos:** logado como e-mail X, aceite um convite emitido para o e-mail Y.
- **Seguro:** `CONVITE_DE_OUTRO_EMAIL` barra.

### 9.3 Reuso e expiração
- **Passos:** aceite o mesmo convite duas vezes; aceite um vencido/revogado.
- **Seguro:** segunda vez e vencido → inválido.

### 9.4 Cadastro por convite forjando o e-mail
- **Passos:** em `POST /api/auth/register/invitation`, mande um `email`
  diferente do vinculado ao token.
- **Seguro:** o backend ignora o e-mail do corpo e usa o do convite.
- **Vulnerável:** cria conta com e-mail arbitrário já "confirmado".

### 9.5 Tokens de reset/confirmação
- **Passos:** reuse um token de `password-reset/confirm` já usado; use um
  expirado; troque caracteres.
- **Seguro:** uso único, com expiração.

---

## 10. WebSocket da captura

### 10.1 Autorização no handshake
- **Passos:** sem estar logado (ou como membro de outra org), abra
  `ws(s)://host/api/captures/<id>/live`.
- **Seguro:** handshake recusado para não-dono; exige sessão.
- **Vulnerável:** conecta e recebe os quadros JPEG de captura alheia.

### 10.2 Validação de `Origin` no WS
- **Passos:** abra o WS a partir de outra origem (o handshake carrega `Origin`).
- **Seguro:** o servidor valida `Origin`.

### 10.3 Mensagens de controle abusivas
- **Passos:** pelo socket, mande ações malformadas/fora de faixa
  (`{type:'click', x:-99999}`, tipos desconhecidos, JSON quebrado, binário).
- **Seguro:** servidor valida e ignora/fecha; sem crash.

---

## 11. Validação de entrada e upload

- **Passos:** na captura/registro, envie **URLs** maliciosas (SSRF:
  `http://169.254.169.254/...`, `http://localhost:8080/...`,
  `file://`), domínios internos, esquemas estranhos. Em uploads de vídeo, envie
  tipo/tamanho inesperado e nome com `../` (path traversal).
- **Seguro:** o backend valida esquema/host (sem SSRF) e nome de arquivo.
- **Vulnerável:** o servidor busca a URL interna, ou aceita traversal.

---

## 12. Cabeçalhos de segurança e exposição

- **Passos:** inspecione os headers de resposta do HTML e das APIs.
- **Verifique a presença de:** `Content-Security-Policy`,
  `X-Content-Type-Options: nosniff`, `X-Frame-Options`/`frame-ancestors`
  (clickjacking), `Referrer-Policy`, `Strict-Transport-Security` (HTTPS),
  `Cache-Control: no-store` nas respostas com dados sensíveis.
- **Clickjacking:** tente embutir o app num `<iframe>` de outra origem.
- **Vazamento:** procure stack traces, versões de framework, chaves ou PII em
  respostas de erro, no bundle JS e em `console`/Network. Confirme que o e-mail
  da pessoa e outros dados não vão em query string.

---

## 13. O que relatar

Para cada achado:
1. **Título** e categoria (ex.: IDOR, XSS armazenado, CSRF, lógica de negócio).
2. **Gravidade** (crítica/alta/média/baixa) e impacto no nosso sistema.
3. **Passo a passo reproduzível**: a requisição exata (método, URL, headers,
   corpo) e a resposta.
4. **Resultado esperado vs. obtido.**
5. **Correção sugerida** (no backend quase sempre; no front quando for render,
   link, redirect ou armazenamento).

> Lembrete: o front é a primeira barreira, mas **toda decisão de autorização e
> validação precisa valer no backend**. Um achado em que "o botão some mas a API
> deixa" é uma falha do servidor, e é o tipo mais importante de encontrar aqui.

---

## 14. Prompt pronto para o outro chat

Cole o texto abaixo (e anexe este arquivo) no outro assistente:

```
Você é um pentester autorizado. Vou te dar o roteiro de testes de segurança do
NOSSO sistema (anexo) — uma SPA React que uso em ambiente de teste local. Você
tem permissão para testar APENAS este sistema de teste, em localhost/staging
nosso. Está FORA DE ESCOPO: DoS/flood, força bruta massiva, qualquer coisa
destrutiva ou contra produção/terceiros.

Trabalhe pelas seções do roteiro, da §3 à §12. Para cada teste, me diga a
requisição exata que você faria (método, URL, headers incluindo cookie/CSRF/
X-Organizacao-Id, corpo), o que seria o resultado seguro e o que indicaria
vulnerabilidade. Priorize IDOR/BOLA e escalonamento de papel (§4), porque o
front só esconde botões e quem decide é o backend. Não faça nada fora do escopo
e não execute ataques de volume. Ao final, entregue um relatório no formato da
§13, com os achados ordenados por gravidade.
```
