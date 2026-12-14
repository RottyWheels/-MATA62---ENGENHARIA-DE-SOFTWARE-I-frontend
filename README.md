# Veridt — Frontend

Plataforma web para capturar e gravar o conteúdo de páginas da internet, produzindo **evidências digitais rastreáveis**. Advogados e usuários comuns compram créditos (Mercado Pago ou Pix) e os usam para registrar capturas de tela ou vídeos de navegação. Depois, consultam os registros, geram relatórios e exportam ZIP.

Este repositório contém **a base do frontend**: ambiente, ferramentas e infraestrutura compartilhada. O backend (monólito modular em Java 25 + Spring Boot 4.1 + Spring Modulith) fica em [`igor377/MATA62---ENGENHARIA-DE-SOFTWARE-I`](https://github.com/igor377/MATA62---ENGENHARIA-DE-SOFTWARE-I).

Requisitos, ADRs e táticas arquiteturais estão em [`iuryyxd/MATA62-Veridt`](https://github.com/iuryyxd/MATA62-Veridt). As telas finais vêm do [Figma do Veridt](https://www.figma.com/design/D4vDhuk1DBAJY9knexl7Hs/Veridt?node-id=0-1); o tema foi centralizado em `src/index.css` para facilitar a troca.

> **Estado atual:** ambiente configurado, rotas e layouts prontos e todos os módulos do backend (`identity`, `organization`, `credits`, `capture`, `records`) integrados na branch `desenv`, que está completa (ver [Integração com o backend](#integração-com-o-backend)). Cada tela funciona tanto contra o backend real quanto contra os mocks. O fluxo de autenticação (cadastro, login, recuperação e redefinição de senha, confirmação de e-mail, logout) e a organização (membros, convites, escritórios, auditoria) estão ligados. O visual segue o Figma (cor `#0F7C69`, telas públicas divididas e barra lateral verde). A compra de créditos (pacotes, faturamento, Pix e Mercado Pago), o histórico de compras e a lista dos registros (filtros, detalhes com os hashes, relatório e download) funcionam. Na captura, o formulário de Novo Registro (com custo e saldo) abre o navegador remoto (abrindo, site fora do ar e pronto), com captura de tela, gravação com cronômetro, conclusão (diálogo com o número do registro e "Ver registro"), falha ("Tentar novamente") e cancelamento (ver [Rotas](#rotas) e o [planejamento](docs/planejamento/telas-captura-e-registros.md)).
>
> O que foi entregue em cada sprint está em [`docs/sprints/`](docs/sprints/): [Sprint 1](docs/sprints/sprint-1.md), [Sprint 2](docs/sprints/sprint-2.md).

## Stack

| Área                    | Tecnologia                                                              |
| ----------------------- | ----------------------------------------------------------------------- |
| Runtime / gerenciador   | Node 24 LTS, pnpm 12 (via Corepack)                                     |
| Build                   | Vite 8 + React 19 + TypeScript 6 (`strict`, `noUncheckedIndexedAccess`) |
| Rotas                   | React Router 8 (modo data, `createBrowserRouter`, `lazy`)               |
| Estado do servidor      | TanStack Query 5 (+ Devtools em dev)                                    |
| HTTP                    | Axios                                                                   |
| Cliente da API          | orval (Axios + hooks TanStack Query)                                    |
| Formulários / validação | React Hook Form + Zod 4 + `@hookform/resolvers`                         |
| Máscaras                | react-imask                                                             |
| UI                      | Tailwind CSS 4 + shadcn/ui (Radix, preset Nova) + lucide-react          |
| Tabelas                 | TanStack Table 9                                                        |
| Datas                   | date-fns (locale `ptBR`)                                                |
| Notificações            | sonner (via shadcn)                                                     |
| Mocks                   | MSW 3                                                                   |
| Testes                  | Vitest 5 + Testing Library + jsdom · Playwright                         |
| Qualidade               | ESLint 10 (flat config, `typescript-eslint`, `react-hooks`) + Prettier  |

## Design (Figma)

O visual foi aplicado a partir da visualização do [Figma do Veridt](https://www.figma.com/design/D4vDhuk1DBAJY9knexl7Hs/Veridt?node-id=0-1):

- **Tokens** em `src/index.css`: cor principal `#0F7C69` (`--brand`), barra lateral verde, raio `0.5rem`. O Figma só define o modo claro, que é o padrão; o modo escuro continua suportado pela classe `dark` no `<html>`, com tokens derivados da marca.
- **Telas públicas** (`PublicLayout`): painel verde com logo e ilustração à esquerda e formulário à direita; no celular, só o formulário.
- **Login**: "Acesse sua conta", senha com botão de mostrar/ocultar, "Esqueci a senha". Foi acrescentado o link "Criar conta", que não aparece no Figma, para a tela de cadastro continuar acessível.
- **Cadastro**: abas "Usuário Comum | Advogado"; para advogado, a lista "Inscrições na OAB", com o número no formato `000000/UF` do Figma (validado contra as 27 UFs) e o tipo (principal, suplementar ou estagiário). "Adicionar inscrição" inclui mais linhas; a primeira não pode ser removida.
- **Área logada** (`AppLayout`): barra lateral verde sem cabeçalho, com "Novo Registro", "Lista dos Registros" e "Comprar Créditos"; no rodapé, inicial do nome, nome, "Créditos: N" e "Sair da conta". No celular, a barra vira um `sheet` aberto por uma faixa verde no topo.
- **Páginas**: título grande e subtítulo verde (`PageHeader`); a listagem usa as colunas do Figma (Status, Data/hora início, Data/hora fim, Ações).

**Limitação:** o conector do Figma exige acesso de edição ao arquivo, e a conta conectada só tem visualização. Por isso cores, tamanhos e textos foram lidos de capturas de tela, não das variáveis do arquivo, e a fonte continua a Geist (a do Figma não pôde ser confirmada). Com acesso de edição, confira os tokens de `src/index.css` com as variáveis do Figma.

## Compra de créditos (REQ 05–07)

Segue o Figma "Compra Créditos" numa única tela (`PurchasePage`), em vez das três etapas separadas da especificação; `/creditos/checkout/:pacoteId` abre a mesma tela com o pacote escolhido.

1. **Escolha do pacote:** Básico, Médio ou Premium, com preço, créditos, valor por crédito e benefícios (Apêndice A), vindos de `GET /api/credits/packages`.
2. **Dados de faturamento** (Apêndice A): nome e e-mail vêm da conta (bloqueados, como no Figma); o CPF é digitado, porque o backend não o devolve em `GET /api/me`; telefone, CEP, endereço, número, complemento, bairro, cidade e estado são validados com os validadores de `shared/lib/validators`. Telefone, CPF e CEP vão à API só com dígitos.
3. **Pagamento:**
   - **Pix:** `POST /api/credits/purchases` devolve o QR Code e o código "copia e cola", mostrados no modal "PIX Gerado". O app consulta `GET /api/credits/payments/{id}` a cada 3 s enquanto o status for `PENDENTE` (um status desconhecido também continua sendo consultado e aparece como "Pagamento em verificação", sem quebrar a tela); ao ficar `APROVADO`, invalida a query de saldo (`['credits', 'balance']`).
   - **Mercado Pago:** a resposta traz `checkoutUrl` (o `init_point` do Checkout Pro) e o usuário é levado para lá; o retorno cai em `/creditos/pagamento/{id}`, que acompanha o status. Se o `checkoutUrl` for da mesma origem do app (o provedor falso do backend aponta para a própria página de status), a navegação acontece sem recarregar. Enquanto o pedido de cartão está `PENDENTE`, a página de status mostra "Pagar até" (`expiresAt`, 24 h por padrão no backend), explica que dá para tentar outro cartão no mesmo pedido até o prazo e, se o checkout for o do Mercado Pago (outra origem), oferece "Continuar pagamento".
4. **Idempotência:** cada pedido envia um cabeçalho `Idempotency-Key` (UUID). Repetir o mesmo pedido (ex.: depois de uma falha de rede) reusa a chave e o backend devolve o pedido já criado, com 200 em vez de 201; os dois são sucesso. Como o backend devolve o pedido antigo para a mesma chave mesmo que o corpo mude, um pedido diferente (outro pacote, método ou faturamento) ganha uma chave nova. Se o provedor não responder, a compra volta 503 `PAGAMENTO_INDISPONIVEL` sem cobrar nada: o formulário explica isso (sem o toast genérico de erro no servidor) e o próximo clique repete o pedido com a mesma chave.
5. **Saldo:** vem de `GET /api/credits/balance` (`{ balance }`), com query própria. `GET /api/me` não traz saldo: o módulo `identity` não depende de `credits`.
6. **Simular pagamento (só em desenvolvimento):** enquanto não há provedor, o pedido fica `PENDENTE` até ser aprovado ou recusado por `POST /api/credits/payments/{id}/simulation`. Com `VITE_ENABLE_PAYMENT_SIMULATION=true` no `pnpm dev`, o modal do Pix e a página de status mostram "Simular aprovação" e "Simular recusa"; depois disso, o polling vê o novo status e o saldo é atualizado. O backend precisa de `PAYMENT_SIMULATION_ENABLED=true` (já é o padrão do Compose). No build de produção, os botões e a chamada nem entram no bundle (`import.meta.env.DEV` é `false`).

7. **Créditos por contrato** (instalação dedicada, `PAYMENT_PROVIDER=contract`): a organização não compra; o administrador concede uma cota interna. O app descobre o modo por `GET /api/credits/grants`, rota que só existe por contrato: 200 é contrato, 404 é uma instalação que vende créditos (sem nova tentativa nem aviso). Por contrato, `/creditos` mostra o saldo e as 50 concessões mais recentes (quantidade, justificativa, data e "concedida por você"), e o administrador vê "Conceder créditos" (quantidade de 1 a 1.000.000 e justificativa de até 500 caracteres, com `Idempotency-Key` como na compra). O item do menu vira "Créditos" e aparece para quem consulta os créditos. Se uma compra receber 422 `COMPRA_INDISPONIVEL`, o modo é consultado de novo e a tela troca; uma lista de pacotes vazia mostra "Nenhum pacote à venda no momento."

8. **Histórico de compras** (`/creditos/historico`): lista os pedidos da organização ativa por `GET /api/credits/payments?page=&size=` (data, pacote, método, créditos, valor e status), do mais recente para o mais antigo, com paginação na URL (`?pagina=`) e estados de carregando, vazio e erro com nova tentativa. O link "Histórico de compras" fica no cabeçalho da tela de compra. Por contrato, o fluxo é o de concessões, não de compras.

### Contrato de créditos (backend, módulo `credits` no `desenv`)

| Método | Caminho                                 | Corpo                                             | Resposta                                                                                                                  |
| ------ | --------------------------------------- | ------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------- |
| `GET`  | `/api/credits/packages`                 | —                                                 | 200 `CreditPackage[]`                                                                                                     |
| `GET`  | `/api/credits/balance`                  | —                                                 | 200 `{ balance }`                                                                                                         |
| `POST` | `/api/credits/purchases`                | `PurchaseRequest` + `Idempotency-Key`             | 201 `Payment` (200 ao repetir a chave) / 400 `DADOS_INVALIDOS` / 422 `PACOTE_INDISPONIVEL` / 503 `PAGAMENTO_INDISPONIVEL` |
| `GET`  | `/api/credits/payments/{id}`            | —                                                 | 200 `Payment` / 404 `PAGAMENTO_NAO_ENCONTRADO`                                                                            |
| `GET`  | `/api/credits/payments?page=&size=`     | —                                                 | 200 `{ items, page, size, totalElements, totalPages }` (tela em `/creditos/historico`)                                    |
| `POST` | `/api/credits/payments/{id}/simulation` | `{ approved }`                                    | 200 `Payment` (só com `PAYMENT_SIMULATION_ENABLED=true`)                                                                  |
| `GET`  | `/api/credits/grants`                   | —                                                 | 200 `ContractGrant[]` (só por contrato; nas outras instalações, 404)                                                      |
| `POST` | `/api/credits/grants`                   | `{ quantity, justification }` + `Idempotency-Key` | 201 `ContractGrant` (200 ao repetir a chave) / 400                                                                        |

Os tipos estão em `src/features/credits/api/types.ts`. Status do pedido em português: `PENDENTE`, `APROVADO`, `RECUSADO` e `EXPIRADO`. O `Payment` traz `packageName` e, depois da decisão, `decidedAt`; `expiresAt` é o prazo para pagar (Pix e cartão), `pix` só vem no Pix e `checkoutUrl` só no Mercado Pago (campos ausentes não vêm no JSON). Os dados de faturamento nunca voltam. Erros de campo do faturamento vêm como `billing.<campo>` (ex.: `billing.cep`) e aparecem no campo correspondente; o 422 `PACOTE_INDISPONIVEL` aparece no seletor de pacotes e recarrega a lista. Pacotes e valores são provisórios no backend.

Sem provedor de pagamento, o backend devolve um Pix fictício: o QR Code é um PNG transparente de 1×1 pixel e o copia-e-cola começa com `PIX-FICTICIO-VERIDT-`. A tela mostra os dois normalmente, mas não dá para pagar no banco: use "Simular aprovação". Os mocks seguem o mesmo comportamento (o pedido fica pendente até a simulação).

Com o `pnpm dev` na porta 5173, defina no `.env` do backend `PAYMENT_FAKE_RETURN_URL=http://localhost:5173/creditos/pagamento`. O padrão (porta 3000) leva o "checkout" do Mercado Pago para o frontend do Docker.

## Captura (REQ 08 a 11)

O usuário escolhe **Tela** ou **Vídeo** antes de começar; não há sessão com várias capturas. O contrato é o do módulo `capture` do backend (README do backend, seção "API").

- **Novo Registro** (`/capturas/nova`): título, URL (com `http://` ou `https://`) e o tipo, com o custo de cada um e o saldo da organização ativa. Tela custa 1 crédito; vídeo custa 2 créditos no início de cada bloco de 5 minutos, inclusive o primeiro (os valores ficam em `features/capture/lib/pricing.ts`, porque o backend não expõe uma rota de preço). O pedido leva o cabeçalho `Idempotency-Key`, o mesmo enquanto os dados não mudam: repetir o envio (queda de rede, sem vaga) devolve a mesma captura sem cobrar de novo. Erros tratados: 402 `SALDO_INSUFICIENTE` (aviso com "Comprar créditos", só para o tipo recusado), 422 `URL_NAO_PERMITIDA` (no campo da URL) e 503 `CAPACIDADE_DE_CAPTURA_ESGOTADA` (aviso no formulário, sem o toast genérico de erro no servidor).
- **Tela** (`/capturas/{id}/sessao`): a imagem é tirada sozinha quando a página abre. A tela consulta o estado até o fim e, concluída, abre o registro (`/registros/{recordId}`) no lugar da captura.
- **Vídeo** (`/capturas/{id}/sessao`): a gravação começa sozinha. O navegador remoto (`RemoteBrowserView`) mostra os quadros JPEG que chegam pelo WebSocket e repassa clique, rolagem, texto, teclas especiais, endereço digitado e voltar. A barra mostra "Parar gravação", o cronômetro, as partes salvas e os créditos gastos. Se a conexão cair, o app avisa e reconecta; a gravação continua no servidor. O endereço retoma a captura ao recarregar a página (com o backend real; nos mocks, recarregar apaga a sessão).
- **Fim**: um resumo com o motivo (parada pelo usuário, saldo esgotado, duração máxima de 1 h, página que não abriu, falha do navegador, reinício do sistema), as partes salvas, os créditos gastos e estornados, "Ver registro" (quando há partes) e "Tentar de novo" (volta ao formulário preenchido, quando nada foi salvo).

### Contrato de captura

| Método | Caminho                   | Corpo                  | Resposta                                                                                          |
| ------ | ------------------------- | ---------------------- | ------------------------------------------------------------------------------------------------- |
| `POST` | `/api/captures`           | `{ type, title, url }` | 202 `Capture` (200 com a chave repetida) / 400 / 402 / 422 `URL_NAO_PERMITIDA` / 503              |
| `GET`  | `/api/captures/{id}`      | —                      | 200 `Capture` / 404 `CAPTURA_NAO_ENCONTRADA`                                                      |
| `POST` | `/api/captures/{id}/stop` | —                      | 202 `Capture` (a gravação fecha a parte em andamento e conclui logo depois)                       |
| `WS`   | `/api/captures/{id}/live` | —                      | Quadros JPEG binários; o cliente manda JSON `click`, `scroll`, `text`, `key`, `navigate` e `back` |

`Capture` traz `id`, `recordId` (o registro existe desde o início), `type`, `state`, `url`, `parts`, `creditsDebited`, `creditsRefunded`, `reason`, `startedAt` e `finishedAt`. Estados: `INICIANDO`, `EM_ANDAMENTO`, `CONCLUIDA`, `INTERROMPIDA` (as partes salvas ficam no registro) e `FALHOU` (crédito estornado). Ao terminar, o servidor fecha o WebSocket com o código 4000 `CAPTURA_ENCERRADA` e a tela consulta o estado final pela rota REST. As escritas levam `X-Organizacao-Id`, como as demais.

Nos mocks, a página "abre" em 0,8 s, cada parte de vídeo dura 2 s e um bloco tem 5 partes; os quadros são desenhados com `OffscreenCanvas` (no jsdom, um JPEG de 1×1) e uma ação do usuário gera um quadro novo, no máximo a cada 250 ms. Endereços de demonstração: `nao-abre` (a página não abre), `falha-gravacao` (o navegador cai 3 s depois de abrir), `sem-vaga` (503) e `localhost`, `10.` ou `192.168.` (422).

## Registros (REQ 12 a 15)

Seguem o Figma "Lista dos Registros" e "Lista dos Registros - Detalhes", mais os estados do [canvas de propostas](https://claude.ai/artifact/SKFcazv49CfXqTM6x7FoyN) (busca, filtros, vazio, processando, relatório).

- **Lista** (`/registros`): título com o domínio do site, status com palavra e cor, horários de início e fim. Busca (título ou URL, com espera de 300 ms), filtros de status e período e paginação ficam na URL (`?q=&status=&periodo=&pagina=`), então o link e o botão voltar funcionam. Estados de carregando, vazio ("Fazer o primeiro registro"), sem resultado ("Limpar filtros") e erro ("Tentar novamente").
- **Detalhes** (`/registros/:id`): painel lateral sobre a lista, como no Figma. Mostra os campos do Figma, o site e o SHA-256 completo de cada arquivo, com "Copiar". Em processamento, consulta o registro a cada 5 s até concluir. Fechar volta para a lista com os mesmos filtros.
- **Ancoragem**: o campo "Ancoragem" mostra "Ancorado" (com o horário), "Pendente" ou "—". Enquanto está pendente, o detalhe é consultado a cada 15 s até a ancoragem chegar.
- **Relatório e ZIP**: "Gerar relatório" baixa o PDF do backend e só fica disponível com o registro ancorado. Se o backend ainda responder `RELATORIO_PENDENTE`, aparece um aviso e o registro é recarregado. "Fazer download (.zip)" fica disponível com o registro concluído; antes da ancoragem, um aviso explica que o pacote ainda não traz o relatório nem as provas. Se qualquer download voltar `INTEGRIDADE_VIOLADA`, a tela mostra um alerta e desliga os dois botões. Os dois exigem a permissão `EXPORTAR_REGISTROS`.

### Contrato de registros

| Método | Caminho                    | Parâmetros                                                 | Resposta                                                                                     |
| ------ | -------------------------- | ---------------------------------------------------------- | -------------------------------------------------------------------------------------------- |
| `GET`  | `/api/records`             | `page` (desde 0), `size`, `status`, `q`, `from` (ISO 8601) | 200 `Page<RecordSummary>`                                                                    |
| `GET`  | `/api/records/{id}`        | —                                                          | 200 `RecordDetails` / 404                                                                    |
| `GET`  | `/api/records/{id}/report` | —                                                          | 200 `application/pdf` / 409 `RELATORIO_PENDENTE` se não ancorado / 422 `INTEGRIDADE_VIOLADA` |
| `GET`  | `/api/records/{id}/export` | —                                                          | 200 `application/zip` / 409 se não concluído                                                 |

Os tipos estão em `src/features/records/api/types.ts`. Status: `EM_ANDAMENTO`, `PROCESSANDO`, `CONCLUIDO` e `FALHOU`; um registro cancelado não é criado. Nos mocks, só o usuário de demonstração tem registros (25, com um processando que conclui sozinho em 20 s e dois que falharam); contas novas veem a lista vazia.

## Organização: membros, convites e escritórios

- **Organização** (`/organizacao`, só administrador): membros da organização ativa com nome, e-mail, data de entrada e papel. Mudar o papel ou remover alguém pede confirmação, porque o backend encerra as sessões da pessoa (e as suas, se for você). Abaixo ficam os convites pendentes, com o prazo e "Vencido" para os que passaram de 7 dias: "Convidar" (e-mail e papel, com o que cada papel pode fazer), "Reenviar" (novo prazo) e "Revogar". Na organização pessoal, a tela explica que ela não recebe membros e oferece criar um escritório.
- **Criar escritório**: no seletor de organizações (qualquer conta) e na tela da organização pessoal. Depois de criar, o app passa a mostrar o escritório e abre `/organizacao` para convidar os membros.
- **Convite** (`/convite?token=`, link do e-mail, `INVITATION_URL` no backend): nada é enviado ao abrir a página. Logado, "Aceitar convite" entra na organização e passa a mostrá-la; com a conta de outro e-mail, a tela explica e oferece "Entrar com outra conta". Sem sessão, "Já tenho conta: entrar" vai para o login e volta ao convite; "Criar conta" mostra o cadastro sem o campo de e-mail (a conta usa o e-mail do convite, já confirmado). Convite vencido, revogado ou usado mostra "Convite inválido".
- **Auditoria** (na mesma tela, inclusive na organização pessoal): "Verificar integridade" chama `GET /api/organizations/active/audit/verification` e mostra "Cadeia íntegra" ou "Cadeia quebrada", com a posição e o motivo do primeiro elo quebrado (`SEQ_AUSENTE`, `HASH_DIVERGENTE` etc., em português). "Exportar (NDJSON)" baixa `GET /api/organizations/active/audit/export` com o nome que o backend manda (`auditoria-<id>.ndjson`), um evento por linha, sem IP nem navegador. As duas ações entram na própria auditoria.
- **Cadastro só por convite**: se `/cadastro` receber 422 `CADASTRO_SOMENTE_POR_CONVITE` (instalação dedicada), o formulário dá lugar à explicação de que a conta é criada pelo link do convite.
- **`X-Organizacao-Id`**: vai em toda requisição, menos em `GET /api/organizations`, `PUT /api/organizations/active` e `POST /api/organizations`, que não exigem papel. As escritas em membros e convites (`/api/organizations/active/...`) exigem o cabeçalho; sem ele, o backend responde 409 `ORGANIZACAO_ATIVA_ALTERADA`.

### Contrato de organizações

| Método   | Caminho                                             | Corpo                                  | Resposta                                                                        |
| -------- | --------------------------------------------------- | -------------------------------------- | ------------------------------------------------------------------------------- |
| `POST`   | `/api/organizations`                                | `name`, `type: "ESCRITORIO"`           | 201 `Organization` / 422 `CRIACAO_DE_ORGANIZACAO_INDISPONIVEL`                  |
| `GET`    | `/api/organizations/active/members`                 | —                                      | 200 `Member[]` (`userId`, `fullName`, `email`, `role`, `joinedAt`)              |
| `PUT`    | `/api/organizations/active/members/{userId}/role`   | `role`                                 | 200 `Member` / 409 `ULTIMO_ADMINISTRADOR`                                       |
| `DELETE` | `/api/organizations/active/members/{userId}`        | —                                      | 204 / 409 `ULTIMO_ADMINISTRADOR`                                                |
| `GET`    | `/api/organizations/active/invitations`             | —                                      | 200 `Invitation[]` (`id`, `email`, `role`, `createdAt`, `expiresAt`, `expired`) |
| `POST`   | `/api/organizations/active/invitations`             | `email`, `role`                        | 201 `Invitation` / 409 `JA_E_MEMBRO`                                            |
| `POST`   | `/api/organizations/active/invitations/{id}/resend` | —                                      | 201 `Invitation`                                                                |
| `DELETE` | `/api/organizations/active/invitations/{id}`        | —                                      | 204                                                                             |
| `POST`   | `/api/invitations/accept`                           | `token`                                | 200 `{ organizationId }` / 422 `CONVITE_INVALIDO`, `CONVITE_DE_OUTRO_EMAIL`     |
| `POST`   | `/api/auth/register/invitation`                     | dados do cadastro sem `email`, `token` | 201 `UserResponse` / 422 `CONVITE_INVALIDO`                                     |
| `GET`    | `/api/organizations/active/audit/verification`      | —                                      | 200 `{ valid, seq, reason }`                                                    |
| `GET`    | `/api/organizations/active/audit/export`            | —                                      | 200 `application/x-ndjson`                                                      |

A organização pessoal não recebe convites nem muda membros (422 `ORGANIZACAO_PESSOAL`); por isso a tela nem mostra as listas nela.

## Pré-requisitos

- **Node 24** (veja `.nvmrc`).
- **pnpm 12**, habilitado pelo Corepack (a versão está fixada em `packageManager` no `package.json`):

  ```bash
  corepack enable pnpm
  ```

  Sem permissão para o `corepack enable`, use `corepack pnpm <comando>` no lugar de `pnpm <comando>`.

- Docker (opcional, para a imagem de produção).

## Como rodar

```bash
pnpm install
cp .env.example .env
```

### Com o backend

Resumo (detalhes em [Integração com o backend](#integração-com-o-backend)):

1. No repositório do backend, use a branch `desenv` (todos os módulos já integrados), crie o `.env` a partir do `.env.example` com `RESET_URL=http://localhost:5173/redefinir-senha` e `CONFIRMATION_URL=http://localhost:5173/confirmar-email`, e suba tudo com `docker compose up --build` (na porta 3000, pelo Compose, os padrões já servem).
2. No `.env` deste repositório, deixe `VITE_ENABLE_MOCKS=false` e rode:

```bash
pnpm dev
```

O Vite (porta 5173) faz proxy de `/api` (inclusive o WebSocket da captura) e `/v3/api-docs` para `VITE_BACKEND_URL`. Frontend e API ficam **na mesma origem** por causa do cookie de sessão e do CSRF, por isso **não há CORS**.

### Sem o backend (mocks)

No `.env`, defina `VITE_ENABLE_MOCKS=true` e rode `pnpm dev`. O MSW intercepta as chamadas no navegador. Os handlers ficam em `src/mocks/handlers/` e são os mesmos usados pelo Vitest. Os de autenticação imitam o backend real (respostas, códigos de erro e o formato `ErrorResponse`); os de créditos seguem o contrato provisório. Para testar a tela `/redefinir-senha` nos mocks, use `?token=token-de-teste`.

Há duas contas já cadastradas (definidas em `src/mocks/handlers/auth.ts`):

| E-mail                 | Senha                | Situação                                                           |
| ---------------------- | -------------------- | ------------------------------------------------------------------ |
| `demo@veridt.test`     | `senha-demo-123`     | e-mail confirmado, com registros e créditos                        |
| `pendente@veridt.test` | `senha-pendente-123` | e-mail não confirmado: o login responde 403 `EMAIL_NAO_CONFIRMADO` |

O demo administra o escritório "Moraes & Lima", com outros membros e convites (um deles vencido), e é registrador no "Escritório Exemplo" e consulta na "Instituição Exemplo". Para testar o convite: `/convite?token=convite-demo` é um convite para a conta demo (aceite logado) e `/convite?token=convite-novo` é para `convidada@veridt.test`, que ainda não tem conta (cadastro pelo link). Os convites criados na tela escrevem o link no console (`[mocks] Convite para…`).

`/confirmar-email?token=token-de-confirmacao` confirma a conta pendente. Contas criadas pelo cadastro também nascem sem confirmação; como não há servidor de e-mail, o mock escreve o link no console do navegador (`[mocks] E-mail de confirmação…`), no papel do Mailpit. Abra-o na mesma aba sem recarregar (recarregar apaga as contas criadas). Cada reenvio gera um link novo e invalida o anterior.

Os dados dos mocks ficam só na memória da página: ao recarregar, os cadastros feitos somem e volta apenas o usuário de demonstração.

## Integração com o backend

O frontend segue o backend da branch `desenv`, que está completa: módulos `identity` (REQ 01–04), `organization`, `credits` (REQ 05–07), `capture` (REQ 08–11) e `records` (REQ 12–15), além das correções do pentest (throttle de login e recuperação de senha, cookie `Secure`).

### Como subir

Pré-requisito: Docker Desktop. Não é preciso instalar Java: o `Dockerfile` do backend compila com Maven dentro do container.

```bash
cd ../MATA62---ENGENHARIA-DE-SOFTWARE-I
git switch desenv
cp .env.example .env
```

No `.env` do backend, defina `POSTGRES_PASSWORD`, `S3_SECRET_KEY`, `RESET_URL=http://localhost:5173/redefinir-senha` e `CONFIRMATION_URL=http://localhost:5173/confirmar-email`. Depois:

```bash
docker compose up --build
```

Com o backend em `http://localhost:8080` e `VITE_ENABLE_MOCKS=false`, rode `pnpm dev` aqui e abra `http://localhost:5173`. Os e-mails de recuperação de senha e de confirmação aparecem no Mailpit, em `http://localhost:8025`.

### Contrato de autenticação

| Método  | Caminho                                | Corpo                                                              | Resposta                                                       |
| ------- | -------------------------------------- | ------------------------------------------------------------------ | -------------------------------------------------------------- |
| `GET`   | `/api/auth/csrf`                       | —                                                                  | 204 + cookie `XSRF-TOKEN`                                      |
| `POST`  | `/api/auth/register`                   | `fullName`, `email`, `password`, `cpf`, `type`, `oabRegistrations` | 201 `UserResponse` / 400 / 409                                 |
| `POST`  | `/api/auth/login`                      | `email`, `password`                                                | 204 / 401 `CREDENCIAIS_INVALIDAS` / 403 `EMAIL_NAO_CONFIRMADO` |
| `POST`  | `/api/auth/logout`                     | —                                                                  | 204                                                            |
| `POST`  | `/api/auth/password-reset`             | `email`                                                            | 202 (sempre)                                                   |
| `POST`  | `/api/auth/password-reset/confirm`     | `token`, `newPassword`                                             | 204 / 422 `TOKEN_INVALIDO`                                     |
| `POST`  | `/api/auth/email-confirmation/confirm` | `token`                                                            | 204 / 422 `TOKEN_INVALIDO` / 400                               |
| `POST`  | `/api/auth/email-confirmation/resend`  | `email`                                                            | 202 (sempre) / 400                                             |
| `GET`   | `/api/me`                              | —                                                                  | 200 `UserResponse` / 401 `NAO_AUTENTICADO`                     |
| `PATCH` | `/api/me`                              | `fullName`                                                         | 200 `UserResponse` / 400                                       |
| `PUT`   | `/api/me/password`                     | `currentPassword`, `newPassword`                                   | 204 / 422 `SENHA_ATUAL_INCORRETA` / 429 `MUITAS_TENTATIVAS`    |
| `PUT`   | `/api/me/oab-registrations`            | `oabRegistrations`                                                 | 200 `UserResponse` / 409 `OAB_JA_CADASTRADA` / 422             |

- **`GET /api/me`** já está no `desenv`: o app descobre quem está logado por ele e, sem sessão, volta para o login.
- **Confirmação de e-mail** (no `desenv`): a conta nasce sem o e-mail confirmado e o login responde 403 `EMAIL_NAO_CONFIRMADO` (só com a senha certa; senha errada continua 401). Por isso o cadastro não entra sozinho: mostra "Confirme seu e-mail", com o endereço, a validade de 24 h e "Reenviar e-mail". O link do e-mail abre `/confirmar-email?token=…`, que faz **um** `POST` ao montar (nunca `GET` nem loader, para antivírus que abrem links não confirmarem a conta), tira o token da URL com `replace` e não o mostra em nenhuma mensagem. O reenvio responde sempre 202 e a tela mostra sempre a mesma mensagem, sem revelar se o e-mail existe; o botão fica 60 s desativado, com contagem regressiva. Redefinir a senha também confirma o e-mail. O interceptor não mostra o toast "Acesso negado" no 403 `EMAIL_NAO_CONFIRMADO` (o de CSRF vem com `ACESSO_NEGADO`). O backend apaga contas não confirmadas depois de 7 dias (`UNCONFIRMED_ACCOUNT_RETENTION`).
- **Editar Perfil** (`/perfil/editar`): cada parte salva pela sua rota. O nome vai por `PATCH /api/me`; e-mail, CPF e tipo de conta não mudam. As inscrições na OAB (só advogado) vão por `PUT /api/me/oab-registrations`, que substitui a lista inteira, com as mesmas regras e o mesmo campo do cadastro. A senha vai por `PUT /api/me/password`, com a senha atual: a sessão continua com outro ID (o app renova o token CSRF, como no login) e as outras sessões da conta são encerradas. As respostas com o usuário atualizam a query `['me']` sem nova consulta.
- **Login devolve 204 sem corpo.** Depois dele o app renova o token CSRF (o Spring troca o token ao autenticar) e busca o usuário em `GET /api/me`.
- **`UserResponse`** traz `id`, `fullName`, `email`, `type`, `oabRegistrations` e `createdAt`. Não traz CPF nem saldo de créditos: o saldo vem de `GET /api/credits/balance` (ver [Compra de créditos](#compra-de-créditos-req-0507)).
- **OAB:** cada linha da lista vira uma inscrição `{ number, state, type }` em `oabRegistrations`. A tela aplica as regras do `OabValidator` do backend: ao menos uma para advogado, no máximo 30, sem repetidas (zeros à esquerda contam como o mesmo número) e só uma principal.
- **Senha:** de 8 a 128 caracteres, com letra, número e símbolo (`PasswordPolicy` do backend). O cadastro e a redefinição validam a mesma regra antes de enviar.
- **Erros:** o backend responde com `ErrorResponse` (`{ timestamp, status, code, message, errors[{ field, message }] }`), não com `ProblemDetail`. O `applyProblemDetailToForm` aceita os dois formatos. Erros de uma inscrição (`oabRegistrations[1].number`) vão para a linha certa, pelo `resolveField`, e erros sem `errors[]` (409 `EMAIL_JA_CADASTRADO`, `CPF_JA_CADASTRADO`, `OAB_JA_CADASTRADA`) vão para o campo certo pelo `code`.
- **Créditos, captura e registros** já estão no `desenv` (módulos `credits`, `capture` e `records`): com `VITE_ENABLE_MOCKS=false`, as telas de compra, captura ao vivo e registros funcionam contra o backend real.

## Rotas

| Rota                               | Tela                                               | Acesso      | Estado |
| ---------------------------------- | -------------------------------------------------- | ----------- | ------ |
| `/login`                           | Login                                              | pública     | pronta |
| `/cadastro`                        | Cadastro (advogado ou usuário comum)               | pública     | pronta |
| `/recuperar-senha`                 | Solicitar recuperação de senha                     | pública     | pronta |
| `/redefinir-senha?token=`          | Nova senha (link do e-mail do backend)             | pública¹    | pronta |
| `/confirmar-email?token=`          | Confirmação do e-mail (link do e-mail do backend)  | pública¹    | pronta |
| `/convite?token=`                  | Aceite do convite ou cadastro pelo convite         | pública¹    | pronta |
| `/`                                | Redireciona para `/registros`                      | autenticada | pronta |
| `/creditos`                        | Compra: pacotes, faturamento e pagamento           | autenticada | pronta |
| `/creditos/checkout/:pacoteId`     | A mesma tela, com o pacote já escolhido            | autenticada | pronta |
| `/creditos/pagamento/:pagamentoId` | Status do pagamento (retorno do Mercado Pago, Pix) | autenticada | pronta |
| `/creditos/historico`              | Histórico de compras (pacote, valor e status)      | autenticada | pronta |
| `/capturas/nova`                   | Novo registro: título, URL, custo e saldo          | autenticada | pronta |
| `/capturas/:id/sessao`             | Navegador remoto ao vivo                           | autenticada | pronta |
| `/registros`                       | Lista: busca, filtros e paginação na URL           | autenticada | pronta |
| `/registros/:id`                   | A lista com o painel de detalhes, relatório e ZIP  | autenticada | pronta |
| `/organizacao`                     | Membros e convites (só administrador)              | autenticada | pronta |
| `*`                                | 404                                                | —           | pronta |

- ¹ `/redefinir-senha`, `/confirmar-email` e `/convite` abrem mesmo com sessão ativa, porque o link chega por e-mail. Redefinir a senha encerra todas as sessões do usuário no backend.
- As rotas autenticadas ficam sob o `RequireAuth`, que consulta `GET /api/me`. Sem sessão (401), ele redireciona para `/login?redirect=<rota>`.
- As rotas públicas ficam sob o `RedirectIfAuthenticated`: quem já está logado vai para `/` (ou para o `?redirect=`, aceito só se for um caminho interno).
- Layouts e páginas são carregados sob demanda (`lazy`), um chunk por tela.
- Ao iniciar, o app chama `GET /api/auth/csrf`, e repete após login e logout, porque o Spring troca o token.

### Variáveis de ambiente

| Variável                         | Padrão                   | Descrição                                                       |
| -------------------------------- | ------------------------ | --------------------------------------------------------------- |
| `VITE_BACKEND_URL`               | `http://localhost:8080`  | Alvo do proxy do Vite em desenvolvimento                        |
| `VITE_ENABLE_MOCKS`              | `false`                  | `true` liga o MSW no navegador (só em `dev`)                    |
| `VITE_ENABLE_PAYMENT_SIMULATION` | `true` no `.env.example` | `true` mostra "Simular pagamento" (só em `dev`, nunca no build) |
| `VITE_MOCK_CREDITS_CONTRACT`     | `false`                  | Só com os mocks: `true` simula uma instalação por contrato      |

## Scripts

| Script              | O que faz                                                          |
| ------------------- | ------------------------------------------------------------------ |
| `pnpm dev`          | Servidor de desenvolvimento                                        |
| `pnpm build`        | `tsc -b && vite build`                                             |
| `pnpm preview`      | Serve o `dist/`                                                    |
| `pnpm lint`         | ESLint                                                             |
| `pnpm format`       | Prettier (escreve) · `pnpm format:check` só checa                  |
| `pnpm typecheck`    | Checagem de tipos                                                  |
| `pnpm test`         | Vitest (uma execução) · `pnpm test:watch`                          |
| `pnpm e2e`          | Playwright (sobe o `pnpm dev` com mocks)                           |
| `pnpm e2e:real`     | Playwright contra o backend real no Docker (porta 5174, sem mocks) |
| `pnpm api:generate` | Gera o cliente da API com o orval                                  |

## Gerar o cliente da API

```bash
pnpm api:generate
```

Lê `http://localhost:8080/v3/api-docs` (ou `ORVAL_INPUT=<url ou arquivo>`) e gera, em `src/shared/api/generated/`, os modelos e os hooks do TanStack Query por tag (`tags-split`), usando o mutator `customInstance` de `src/shared/api/http.ts`.

- **O backend ainda não expõe OpenAPI** (pendência 1). Até lá, os endpoints são escritos à mão em `features/*/api/`, no mesmo formato que o orval geraria.
- **Commite a pasta `generated/`** depois de gerar: o build não depende do orval nem do backend rodando.
- Os caminhos do OpenAPI vêm com `/api`. O `customInstance` remove esse prefixo, porque a instância Axios já usa `baseURL: '/api'`.

## Testes

```bash
pnpm test
pnpm exec playwright install chromium   # só na primeira vez
pnpm e2e
```

Para o E2E contra o backend real (cadastro → link de confirmação lido no Mailpit → login → Pix → "Simular aprovação" → status aprovado → saldo sobe → e-mail "Compra de créditos confirmada"), suba o backend da branch `desenv` com `docker compose up --build` e rode `pnpm e2e:real`. Ele cria contas e pedidos de verdade no banco de desenvolvimento. `e2e/real-backend/organization.real.spec.ts` cria um escritório pelo seletor, convida uma pessoa sem conta e outra com conta, cadastra a primeira e faz a segunda aceitar pelos links do Mailpit, muda um papel e remove um membro (a sessão da pessoa removida cai). `e2e/real-backend/audit.real.spec.ts` verifica a cadeia de auditoria e confere a exportação NDJSON. `e2e/real-backend/contract-credits.real.spec.ts` fica desligado: só roda com `E2E_CREDITS_CONTRACT=true` contra uma instalação dedicada (o backend recusa `PAYMENT_PROVIDER=contract` no modo compartilhado, e o dedicado exige banco próprio, assinatura `REMOTE` e TSA RFC 3161). `e2e/real-backend/capture.real.spec.ts` compra créditos, faz uma captura de tela de `https://example.com/` (cobra 1 crédito, espera "Ancorado" e baixa o PDF e o ZIP) e uma gravação (cobra 2 créditos, clica, rola e para). Para ele, o backend precisa aceitar a origem do front no WebSocket: suba com `CAPTURE_ALLOWED_ORIGINS="http://localhost:3000,http://localhost:5174"` e com o `.env` atualizado a partir do `.env.example` (sem `APP_DB_PASSWORD`, o backend reinicia em loop).

- **Vitest** (`jsdom`): setup em `src/test/setup.ts` com `@testing-library/jest-dom` e o servidor MSW (`onUnhandledFrame: 'error'`). Cobre os validadores (CPF, CEP, telefone, OAB/UF), a formatação, o `applyProblemDetailToForm`, o interceptor HTTP, o formulário de cadastro (a OAB só aparece e só é exigida para advogado; o formato `número/UF`; várias inscrições com tipo, repetidas, duas principais e remoção; a política de senha; o corpo enviado à API; erros de campo e conflitos 409 do backend), a redefinição de senha pelo link do e-mail, a confirmação de e-mail (os estados de `/confirmar-email`, um POST só no StrictMode, o token fora da URL, o 403 no login e o bloqueio de 60 s do reenvio), o login (incluindo o bloqueio de _open redirect_), o `RequireAuth`, a captura (contrato contra os mocks, `useCaptureSocket` com o WebSocket simulado, o formulário de Novo Registro com custo, saldo, 402 e erros do backend), os registros (API, lista, filtros, paginação, painel, relatório e download) e a compra de créditos (schema de faturamento, pacote pré-escolhido pela URL, Pix fictício com `Idempotency-Key` e aprovação, a mesma chave devolvendo o pedido com 200, chave nova quando o pedido muda, Mercado Pago, 400 `billing.*` e 422 `PACOTE_INDISPONIVEL`, o saldo em `/api/credits/balance`, a tela de status com os status em português, um status desconhecido sem quebrar a página e "Simular pagamento" só com a variável ligada) e o histórico de compras (lista ordenada, estado vazio e erro com nova tentativa). Como o jsdom não implementa `ResizeObserver` nem as APIs de ponteiro usadas pelo Radix, o setup define stubs mínimos.
- **Playwright** (sobe o app com `VITE_ENABLE_MOCKS=true`): `e2e/smoke.spec.ts` testa rota protegida sem sessão → login com `redirect`, e cadastrar → "Confirme seu e-mail" → abrir o link → entrar → layout autenticado (com o saldo e o storage vazio) → sair; `e2e/credits.spec.ts` compra o pacote Médio com Pix, usa "Simular aprovação" e confere o saldo atualizado; `e2e/capture.spec.ts` faz um registro do começo ao fim (novo registro → site aberto → captura de tela → gravação → concluir → diálogo → painel do registro → lista) e o caso do site fora do ar (nada cobrado, volta ao formulário preenchido); `e2e/mobile.spec.ts` percorre login, lista, detalhes, novo registro, sessão e compra em 375 px e falha se alguma tela rolar para o lado; `e2e/email-confirmation.spec.ts` cobre o 403 no login com o reenvio, o link de confirmação (um POST só) e o link inválido pelo teclado, e confere as telas em 375 px; `e2e/keyboard.spec.ts` abre o painel de detalhes com Enter e confere que o foco entra no painel e volta para o link ao fechar.

## Docker

Os arquivos ficam em `docker/`; o build roda a partir da raiz do repositório:

```bash
docker build -f docker/Dockerfile -t veridt-frontend .
```

`docker/Dockerfile` multi-stage: build com Node + pnpm e execução com `nginx:alpine`. O `docker/Dockerfile.dockerignore` tira `node_modules`, `.env` e afins do contexto (o Docker o lê por estar ao lado do `Dockerfile`). O `docker/nginx.conf`:

- serve o `dist/` com fallback de SPA (`try_files $uri /index.html`);
- faz proxy de `/api/` (e do WebSocket `/api/captures/{id}/live`, com `Upgrade`/`Connection` e 1 h de timeout) para `http://backend:8080`, repassando `Host`, `X-Forwarded-For` e `X-Forwarded-Proto`;
- aplica cache longo em `/assets/` e `no-cache` no `index.html`;
- envia `X-Content-Type-Options`, `Referrer-Policy`, `X-Frame-Options: DENY` e uma CSP que permite o SDK do Mercado Pago;
- expõe `GET /healthz` para o healthcheck.

Para testar a imagem com o backend já rodando no Docker, sem mexer no `compose.yaml`, ligue o container na rede do backend (o Compose prefixa o nome da rede com o nome da pasta):

```bash
docker run -d --name veridt_frontend --network mata62---engenharia-de-software-i_veridt-net -p 8081:80 veridt-frontend
```

O app fica em `http://localhost:8081`, com a API pelo nginx. Testado com o backend do `desenv` + `GET /api/me`: telas, fallback da SPA, cabeçalhos de segurança, cadastro, login, `/api/me` e logout.

### Trecho para o `compose.yaml` do backend

Adicione no repositório do backend. O serviço do Spring já se chama `backend` e está na rede `veridt-net`, que é o que o `nginx.conf` espera. O `context` considera os dois repositórios clonados lado a lado na mesma pasta; repare no hífen no início do nome deste repositório:

```yaml
services:
  frontend:
    build:
      context: ../-MATA62---ENGENHARIA-DE-SOFTWARE-I-frontend # caminho deste repositório
      dockerfile: docker/Dockerfile
    # ou: image: veridt-frontend:latest
    ports:
      - '80:80' # ou "3000:80"
    depends_on:
      - backend
    networks:
      - veridt-net
    restart: unless-stopped

networks:
  veridt-net:
    driver: bridge
```

## Estrutura de pastas

```
src/
  app/
    main.tsx              # bootstrap: MSW (opcional em dev), CSRF, providers, router
    providers.tsx         # Theme, QueryClientProvider, Toaster, Devtools
    routes.tsx            # definição das rotas (lazy por feature)
    router.tsx            # createBrowserRouter + redirecionamento em 401
    layouts/              # PublicLayout, AppLayout (sidebar + saldo + menu)
    pages/                # 404 e erro de rota
  features/
    auth/                 # módulo identity (REQ 01–04)
      api/                # endpoints.ts, types.ts, auth.ts (hooks no formato do orval)
      components/         # RequireAuth, RedirectIfAuthenticated, AuthCard, OabRegistrationsField
      lib/                # safeRedirect
      pages/              # Login, Cadastro, Recuperar e Redefinir senha (+ testes)
      schemas/            # schemas Zod
      index.ts            # API pública da feature
    credits/              # módulo credits (REQ 05–07)
      api/                # endpoints.ts, types.ts, credits.ts (hooks, polling do pagamento)
      components/         # PackageCards, PixDialog, PixDetails, PaymentStatusBadge
      pages/              # PurchasePage, PaymentStatusPage, PaymentsHistoryPage (+ testes)
      schemas/            # faturamento (Zod)
    capture/              # módulo capture (REQ 08–11)
      api/                # endpoints.ts, types.ts, capture.ts (preço, sessão, captura de tela, gravação)
      components/         # CaptureCostNotice, RemoteBrowserView, CaptureToolbar, RecordingBadge, ScreenshotStrip, CancelCaptureDialog, CaptureFinishedDialog, CaptureFailedDialog
      hooks/              # useCaptureSocket (WebSocket da sessão, com reconexão), useRetryCapture
      pages/              # NewCapturePage, CaptureSessionPage (+ testes)
      schemas/            # título e URL (Zod)
      types.ts            # protocolo do WebSocket
    records/              # módulo records (REQ 12–15)
      api/                # endpoints.ts, types.ts, records.ts (hooks, consulta do registro em processamento)
      components/         # RecordsTable, RecordsFilters, RecordDetailsSheet, RecordReportDialog
      lib/                # filtros na URL, status, formatação dos detalhes
      pages/              # RecordsPage (lista + painel)
  shared/
    api/
      http.ts             # instância Axios, interceptores, customInstance (orval)
      query-client.ts     # QueryClient da aplicação
      problem-detail.ts   # erros da API (ErrorResponse do backend e RFC 9457)
      generated/          # saída do orval (commitada)
    components/
      ui/                 # componentes shadcn/ui
      form/               # FormTextField, MaskedInput (react-imask), PasswordInput, FormError
      page/               # PageHeader, PagePlaceholder
      Pagination.tsx      # paginação compartilhada (resumo + páginas), usada pelas listas
      theme/              # ThemeProvider (classe `dark` no <html>)
    lib/
      utils.ts            # cn()
      format.ts           # data, moeda (BRL), tamanho de arquivo
      pagination.ts       # pageNumbers() (números de página com reticências)
      validators/         # cpf, cep, phone, oab, uf (+ testes)
  mocks/
    browser.ts            # setupWorker
    server.ts             # setupServer (Vitest)
    handlers/             # handlers MSW por feature
  test/
    setup.ts              # jest-dom, MSW, stubs do jsdom
    render.tsx            # renderRoutes(): memory router + QueryClient
    session.ts            # loginAsDemo(): abre a sessão simulada
e2e/                    # testes Playwright e playwright.config.ts
docker/                 # Dockerfile, Dockerfile.dockerignore, nginx.conf
docs/sprints/           # o que foi entregue em cada sprint
public/                 # arquivos servidos como estão (service worker do MSW)
```

Na raiz ficam só os arquivos que as ferramentas procuram lá: `package.json` (com a configuração do Prettier), `pnpm-lock.yaml`, `pnpm-workspace.yaml`, `index.html` (entrada do Vite), `vite.config.ts` (também a do Vitest, na chave `test`), os `tsconfig*.json`, `eslint.config.js`, `orval.config.ts`, `components.json` (shadcn) e os arquivos de editor e Git (`.editorconfig`, `.gitattributes`, `.gitignore`, `.nvmrc`, `.prettierignore`, `.env.example`).

Use o alias `@/` → `src/`. Uma feature não importa os arquivos internos de outra: dentro dela use imports relativos e, entre features, a API pública `@/features/<nome>`. O ESLint impõe essa regra. O que for comum vai para `shared/`.

## Decisões técnicas

Registradas porque a especificação original conflitava com as versões atuais das bibliotecas:

1. **TypeScript 6.0, não 7.** O template atual do Vite usa TS 7, mas o `typescript-eslint` (8.72) só suporta TypeScript até `<6.1`. Atualize quando o `typescript-eslint` passar a suportar o 7.
2. **ESLint em vez de oxlint.** O template do Vite 8 vem com oxlint; a especificação pede ESLint com `typescript-eslint` e `react-hooks`.
3. **shadcn `field` em vez de `form`.** No registry atual (estilo `radix-nova`), o componente `form` foi descontinuado e substituído por `field`, que também se integra ao React Hook Form.
4. **Pacote `cn`.** O shadcn atual usa o pacote `cn` (substituto de `clsx` + `tailwind-merge`); `src/shared/lib/utils.ts` o reexporta.
5. **Sem `next-themes`.** O `sonner` do shadcn o importa; foi trocado por um `ThemeProvider` próprio e mínimo (`src/shared/components/theme/`), para não adicionar biblioteca fora da stack. A preferência de tema (claro/escuro/sistema) fica no `localStorage`; isso é preferência visual, não dado de sessão.
6. **Fonte Geist** (`@fontsource-variable/geist`): instalada pelo preset Nova do shadcn. Para trocar a tipografia, altere `--font-sans` em `src/index.css`.
7. **MSW 3:** a opção `onUnhandledRequest` virou `onUnhandledFrame`.
8. **TanStack Table 9:** a API mudou para `useTable({ features, columns, data })` com `tableFeatures()` (a `useReactTable` da v8 está em `@tanstack/react-table/legacy`).
9. **CSP:** além de `'self'`, o `connect-src`, o `img-src` e o `frame-src` liberam os domínios do Mercado Pago. O SDK carregado de `sdk.mercadopago.com` faz chamadas para `api.mercadopago.com` e abre iframes; só com `'self'` o checkout não funcionaria.
10. **Interceptor 401:** ignora `/api/me` e `/api/auth/*`, onde o 401 é esperado e tratado pela tela (sem sessão ou credenciais inválidas). Nos demais endpoints, limpa o cache e redireciona para `/login?redirect=<rota>`.
11. **pnpm:** os scripts de instalação só rodam para os pacotes liberados em `pnpm-workspace.yaml` (`allowBuilds`).
12. **Redirecionamento após o login:** quem navega é só o `RedirectIfAuthenticated`, ao ver o usuário na query `['me']`. A tela de login não navega por conta própria: duas navegações concorrentes faziam o app parar em `/` sem conteúdo. Pelo mesmo motivo, `/` → `/registros` é um `loader` com `redirect()`, e não um `<Navigate>`.
13. **Zod 4 e a OAB:** o `superRefine` do cadastro usa `when: () => true`. Sem isso, o Zod 4 só roda a validação condicional (OAB, confirmação de senha) depois que todos os outros campos estão válidos.
14. **Cookie CSRF nos mocks:** o handler de `/api/auth/csrf` grava o cookie direto em `document.cookie`. Com um `Set-Cookie` na resposta simulada, o MSW guardaria o cookie no `localStorage`.
15. **Várias inscrições na OAB:** o Figma desenha um único campo `000000/UF`, mas o backend aceita várias inscrições, de três tipos. A tela mantém o campo do Figma em cada linha, acrescenta o tipo e o botão "Adicionar inscrição". Com uma só inscrição principal, fica igual ao Figma, só com o seletor de tipo a mais.
16. **Falha do MSW não deixa a tela em branco:** se o Service Worker dos mocks não registrar, o app abre mesmo assim e mostra o aviso "Mocks desligados" (detalhes no console). Isso foi observado no navegador embutido do app Claude; em Chrome, Edge ou Firefox normais os mocks funcionam.
17. **Compra numa tela só:** a especificação previa `/creditos` → `/creditos/checkout/:pacoteId` → `/creditos/pagamento/:pagamentoId`; o Figma junta pacotes, faturamento e pagamento numa tela, com o Pix num modal. Segue o Figma; as três rotas continuam existindo.
18. **CPF digitado no faturamento:** o Figma mostra o CPF já preenchido, mas o backend não devolve o CPF em nenhuma resposta, de propósito. O campo fica editável.
19. **Estado como seletor:** o Figma desenha "Estado" como campo de texto; o app usa um seletor com as 27 UFs, para garantir uma sigla válida.
20. **Formato de erro do backend:** o tipo `ProblemDetail` do frontend ganhou `code` e `message`, e a mensagem geral passou a ser `message ?? detail ?? title`. O nome do tipo ficou, para não espalhar a mudança; ele descreve o erro da API, seja `ErrorResponse` ou RFC 9457.
21. **Lista e detalhes numa rota só:** `registros/:id?`, com o id opcional. Com duas rotas, abrir e fechar o painel remontava a lista inteira e o foco do teclado se perdia; agora o painel fecha com animação e o foco volta para o "Ver detalhes" de origem.
22. **Avisos no celular abaixo do topo:** o `Toaster` usa `mobileOffset={{ top: 64 }}`. Na posição padrão, o aviso cobria o botão "Abrir menu" da faixa verde e impedia tocar nele enquanto aparecia (achado pelo E2E em 375 px).

## Pendências a combinar com o backend

Já resolvidas no `desenv`: prefixo `/api`, CSRF para SPA (`csrf.spa()` + `GET /api/auth/csrf`), login em JSON com 401 em JSON, erros de validação com `errors[{ field, message }]`, o formato da OAB (`oabRegistrations`), `GET /api/me`, a confirmação de e-mail, os módulos `credits`, `capture` (WebSocket em `/api/captures/{id}/live`) e `records`, o throttle de login e recuperação de senha (HTTP 429 `MUITAS_TENTATIVAS`, tratado no front) e o cookie `SESSION` com `Secure` em produção (`SESSION_COOKIE_SECURE`).

Ainda em aberto:

1. Adicionar `springdoc-openapi` (linha 3.x, compatível com Spring Boot 4) e expor `/v3/api-docs`, para gerar o cliente com o orval. Até lá, os endpoints seguem escritos à mão em `features/*/api/`.
2. `RESET_URL` apontando para o frontend: o padrão do `compose.yaml` e do `application.properties` ainda é `http://localhost:8080/redefinir-senha`, mas a tela fica no frontend (`http://localhost:5173/redefinir-senha` em dev; em produção, o endereço do nginx). Defina `RESET_URL` no `.env` do backend.
3. `server.forward-headers-strategy=native` (ou `framework`) no `application.properties`, para o Spring respeitar o `X-Forwarded-Proto`/`X-Forwarded-For` enviados pelo nginx. Sem isso, o cookie `Secure`, os redirects e o IP registrado na trilha de auditoria saem errados atrás do proxy.
4. **Créditos — provedor real:** Pix e Checkout Pro do Mercado Pago com `back_urls` apontando para `/creditos/pagamento/{id}`, webhook com assinatura verificada e fora do CSRF, e expiração do Pix (hoje nenhum pedido vira `EXPIRADO`).

## Próximos passos

- Quando o backend expor OpenAPI, trocar os endpoints escritos à mão de `features/*/api/` pelo cliente gerado pelo orval.
- Créditos: ligar ao provedor real (Pix e Checkout Pro) e, se o time quiser, preencher o endereço de faturamento pelo CEP (via backend, para não abrir o `connect-src` da CSP).
- Conferir os tokens de `src/index.css` com as variáveis do Figma quando houver acesso de edição.
