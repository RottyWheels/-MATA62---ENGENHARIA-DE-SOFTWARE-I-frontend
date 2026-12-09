import { delay, http, HttpResponse } from 'msw'

import type {
  ContractGrant,
  CreditPackage,
  Payment,
  PaymentPage,
  PaymentSimulationRequest,
  PaymentStatus,
  PurchaseRequest,
} from '@/features/credits'
import type { ProblemDetail } from '@/shared/api/problem-detail'
import { isValidCpf, isValidUf, onlyDigits } from '@/shared/lib/validators'

import { problem } from '../utils'
import { addCredits, authorize, getBalance, MOCK_DEMO_PERSONAL_ID } from './organizations'

/**
 * Backend de créditos em memória, imitando o módulo `credits` do backend (branch
 * `feature/credits`): status em português, `Idempotency-Key` obrigatório (201 na primeira vez,
 * 200 ao repetir), 422 `PACOTE_INDISPONIVEL`, 400 com `billing.*` e 404 `PAGAMENTO_NAO_ENCONTRADO`.
 * Como no backend sem provedor, o pedido fica `PENDENTE` até a simulação aprovar ou recusar.
 */

/** Os mesmos pacotes (e valores provisórios) da migração `V6__creditos.sql` do backend. */
export const MOCK_PACKAGES: CreditPackage[] = [
  {
    id: 'BASICO',
    name: 'Básico',
    credits: 10,
    pricePerCredit: 5,
    price: 50,
    description: 'Ideal para registros pontuais',
  },
  {
    id: 'MEDIO',
    name: 'Médio',
    credits: 50,
    pricePerCredit: 4.5,
    price: 225,
    description: '10% de desconto por crédito',
  },
  {
    id: 'PREMIUM',
    name: 'Premium',
    credits: 100,
    pricePerCredit: 4,
    price: 400,
    description: '20% de desconto por crédito',
  },
]

/** PNG transparente de 1×1 pixel: o mesmo "QR Code" do provedor falso do backend. */
const PLACEHOLDER_QR_CODE =
  'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNkYAAAAAYAAjCB0C8AAAAASUVORK5CYII='

const IDEMPOTENCY_KEY = /^[A-Za-z0-9_-]{1,100}$/

/** Prazos para pagar, como `PAYMENT_PIX_VALIDITY` e `PAYMENT_CHECKOUT_VALIDITY` do backend. */
const PIX_VALIDITY_MS = 30 * 60_000
const CHECKOUT_VALIDITY_MS = 24 * 60 * 60_000

/** Quantas compras seguidas respondem 503 `PAGAMENTO_INDISPONIVEL` (testes). */
let unavailableAttempts = 0

export function failMockPaymentProvider(attempts = 1) {
  unavailableAttempts = attempts
}

/**
 * Instalação por contrato (`PAYMENT_PROVIDER=contract`): sem pacotes, compra 422
 * `COMPRA_INDISPONIVEL` e as rotas de concessão. No `pnpm dev`, liga com
 * `VITE_MOCK_CREDITS_CONTRACT=true`; nos testes, com `setMockContractMode`.
 */
const defaultContractMode = () => import.meta.env.VITE_MOCK_CREDITS_CONTRACT === 'true'
let contractMode = defaultContractMode()

export function setMockContractMode(value: boolean) {
  contractMode = value
}

type StoredGrant = ContractGrant & { organizationId: string; idempotencyKey: string }
const grants: StoredGrant[] = []

type StoredPayment = Payment & { organizationId: string; idempotencyKey: string }

/** ID do n-ésimo pedido criado nos mocks (1, 2, …), para os testes. */
export const mockPaymentId = (n: number) => `00000000-0000-4000-9000-${String(n).padStart(12, '0')}`

const payments = new Map<string, StoredPayment>()
let nextPaymentId = 1

export function resetCreditsMock() {
  payments.clear()
  nextPaymentId = 1
  unavailableAttempts = 0
  contractMode = defaultContractMode()
  grants.length = 0
  if (!contractMode) seedDemoPayments()
}

/**
 * Algumas compras já concluídas da organização ativa do demo, para o "Histórico de Compras" ter
 * conteúdo no `pnpm dev` (não mexe no saldo: são o passado, já contabilizado).
 */
function seedDemoPayments() {
  const DAY = 24 * 60 * 60_000
  const seed: Array<{
    pkg: (typeof MOCK_PACKAGES)[number]
    method: Payment['method']
    status: PaymentStatus
    daysAgo: number
  }> = [
    { pkg: MOCK_PACKAGES[2]!, method: 'MERCADO_PAGO', status: 'APROVADO', daysAgo: 1 },
    { pkg: MOCK_PACKAGES[1]!, method: 'PIX', status: 'APROVADO', daysAgo: 8 },
    { pkg: MOCK_PACKAGES[0]!, method: 'PIX', status: 'RECUSADO', daysAgo: 15 },
    { pkg: MOCK_PACKAGES[1]!, method: 'MERCADO_PAGO', status: 'EXPIRADO', daysAgo: 23 },
  ]
  seed.forEach(({ pkg, method, status, daysAgo }, i) => {
    // IDs próprios (900+), fora da sequência das compras criadas, que os testes esperam começar em 1.
    const id = mockPaymentId(900 + i)
    const createdAt = new Date(Date.now() - daysAgo * DAY).toISOString()
    payments.set(id, {
      id,
      organizationId: MOCK_DEMO_PERSONAL_ID,
      idempotencyKey: `seed-${id}`,
      packageId: pkg.id,
      packageName: pkg.name,
      method,
      status,
      amount: pkg.price,
      credits: pkg.credits,
      createdAt,
      decidedAt: status === 'PENDENTE' ? undefined : createdAt,
    })
  })
}

/** Aprova ou recusa um pedido pendente, como `PaymentConfirmationService` (repetir não faz nada). */
export function decideMockPayment(id: string, approved: boolean) {
  const payment = payments.get(id)
  if (!payment || payment.status !== 'PENDENTE') return
  payment.status = approved ? 'APROVADO' : 'RECUSADO'
  payment.decidedAt = new Date().toISOString()
  if (approved) addCredits(payment.organizationId, payment.credits)
}

function publicPayment({
  organizationId: _o,
  idempotencyKey: _k,
  ...payment
}: StoredPayment): Payment {
  return payment
}

const notFound = () => problem(404, 'PAGAMENTO_NAO_ENCONTRADO', 'Pagamento não encontrado.')

/** As mesmas regras do `BillingInfoRequest` do backend, com os campos no formato `billing.*`. */
function billingErrors(billing: PurchaseRequest['billing'] | undefined) {
  const errors: NonNullable<ProblemDetail['errors']> = []
  const add = (field: string, message: string) =>
    errors.push({ field: `billing.${field}`, message })
  const blank = (value: string | undefined) => !value?.trim()
  if (!billing) return [{ field: 'billing', message: 'não deve ser nulo' }]
  if (blank(billing.fullName)) add('fullName', 'não deve estar em branco')
  if (blank(billing.email)) add('email', 'não deve estar em branco')
  if (!/^\d{10,11}$/.test(billing.phone ?? '')) add('phone', 'Telefone com DDD, só dígitos')
  if (!isValidCpf(onlyDigits(billing.cpf ?? ''))) add('cpf', 'CPF inválido')
  if (!/^\d{8}$/.test(billing.cep ?? '')) add('cep', 'CEP com 8 dígitos')
  if (blank(billing.street)) add('street', 'não deve estar em branco')
  if (blank(billing.number)) add('number', 'não deve estar em branco')
  if (blank(billing.neighborhood)) add('neighborhood', 'não deve estar em branco')
  if (blank(billing.city)) add('city', 'não deve estar em branco')
  if (!isValidUf(billing.state ?? '')) add('state', 'UF inválida')
  return errors
}

export const creditsHandlers = [
  http.get('*/api/credits/packages', async ({ request }) => {
    await delay(150)
    const access = authorize(request, 'CONSULTAR_CREDITOS')
    if (access instanceof Response) return access
    return HttpResponse.json(contractMode ? [] : MOCK_PACKAGES)
  }),

  http.get('*/api/credits/balance', async ({ request }) => {
    await delay(100)
    const access = authorize(request, 'CONSULTAR_CREDITOS')
    if (access instanceof Response) return access
    return HttpResponse.json({ balance: getBalance(access.organizationId) })
  }),

  http.post('*/api/credits/purchases', async ({ request }) => {
    await delay()
    const access = authorize(request, 'COMPRAR_CREDITOS')
    if (access instanceof Response) return access

    const idempotencyKey = request.headers.get('Idempotency-Key') ?? ''
    if (!IDEMPOTENCY_KEY.test(idempotencyKey)) {
      return problem(400, 'DADOS_INVALIDOS', 'Dados inválidos.', [
        { field: 'idempotencyKey', message: 'cabeçalho Idempotency-Key obrigatório' },
      ])
    }
    // Como no backend: a mesma chave da mesma organização devolve o pedido já criado, com 200.
    const repeated = [...payments.values()].find(
      (p) => p.organizationId === access.organizationId && p.idempotencyKey === idempotencyKey,
    )
    if (repeated) return HttpResponse.json(publicPayment(repeated), { status: 200 })

    if (contractMode) {
      return problem(
        422,
        'COMPRA_INDISPONIVEL',
        'Esta instalação não vende créditos: eles são concedidos pelo administrador.',
      )
    }
    const body = (await request.json()) as PurchaseRequest
    const errors = billingErrors(body.billing)
    if (errors.length > 0) return problem(400, 'DADOS_INVALIDOS', 'Dados inválidos.', errors)

    const pkg = MOCK_PACKAGES.find((p) => p.id === body.packageId)
    if (!pkg) return problem(422, 'PACOTE_INDISPONIVEL', 'Pacote de créditos indisponível.')

    // Como o backend: sem resposta do provedor, nada é cobrado e a mesma chave tenta de novo.
    if (unavailableAttempts > 0) {
      unavailableAttempts--
      return problem(
        503,
        'PAGAMENTO_INDISPONIVEL',
        'O provedor de pagamento está indisponível. Tente novamente em instantes.',
      )
    }

    const id = mockPaymentId(nextPaymentId++)
    const payment: StoredPayment = {
      id,
      organizationId: access.organizationId,
      idempotencyKey,
      packageId: pkg.id,
      packageName: pkg.name,
      method: body.method,
      status: 'PENDENTE',
      amount: pkg.price,
      credits: pkg.credits,
      createdAt: new Date().toISOString(),
    }
    if (body.method === 'PIX') {
      payment.expiresAt = new Date(Date.now() + PIX_VALIDITY_MS).toISOString()
      payment.pix = {
        qrCodeImage: PLACEHOLDER_QR_CODE,
        copyPaste: `PIX-FICTICIO-VERIDT-${id}-${pkg.price.toFixed(2)}`,
        expiresAt: payment.expiresAt,
      }
    } else {
      payment.expiresAt = new Date(Date.now() + CHECKOUT_VALIDITY_MS).toISOString()
      // Como o provedor falso do backend: o "checkout" é a própria página de status do front.
      payment.checkoutUrl = `${window.location.origin}/creditos/pagamento/${id}`
    }
    payments.set(id, payment)
    return HttpResponse.json(publicPayment(payment), { status: 201 })
  }),

  http.get('*/api/credits/payments', async ({ request }) => {
    await delay(150)
    const access = authorize(request, 'CONSULTAR_CREDITOS')
    if (access instanceof Response) return access
    const url = new URL(request.url)
    const page = Number(url.searchParams.get('page') ?? 0)
    const size = Math.min(Number(url.searchParams.get('size') ?? 20), 50)
    const mine = [...payments.values()]
      .filter((p) => p.organizationId === access.organizationId)
      .sort((a, b) => b.createdAt.localeCompare(a.createdAt))
    const body: PaymentPage = {
      items: mine.slice(page * size, page * size + size).map(publicPayment),
      page,
      size,
      totalElements: mine.length,
      totalPages: Math.ceil(mine.length / size),
    }
    return HttpResponse.json(body)
  }),

  http.get('*/api/credits/payments/:id', async ({ params, request }) => {
    await delay(150)
    const access = authorize(request, 'CONSULTAR_CREDITOS')
    if (access instanceof Response) return access
    const payment = payments.get(String(params.id))
    // Pedido de outra organização: a mesma resposta de um ID inexistente.
    if (!payment || payment.organizationId !== access.organizationId) return notFound()
    return HttpResponse.json(publicPayment(payment))
  }),

  http.post('*/api/credits/payments/:id/simulation', async ({ params, request }) => {
    await delay(150)
    const access = authorize(request, 'COMPRAR_CREDITOS')
    if (access instanceof Response) return access
    const payment = payments.get(String(params.id))
    if (!payment || payment.organizationId !== access.organizationId) return notFound()
    const { approved } = (await request.json()) as PaymentSimulationRequest
    decideMockPayment(payment.id, approved)
    return HttpResponse.json(publicPayment(payment))
  }),

  // Só existem por contrato: nas outras instalações, o backend responde 404 (sem a rota).
  http.get('*/api/credits/grants', async ({ request }) => {
    await delay(150)
    if (!contractMode) return new HttpResponse(null, { status: 404 })
    const access = authorize(request, 'CONSULTAR_CREDITOS')
    if (access instanceof Response) return access
    return HttpResponse.json(
      grants
        .filter((g) => g.organizationId === access.organizationId)
        .slice(-50)
        .reverse()
        .map(({ organizationId: _o, idempotencyKey: _k, ...grant }) => grant),
    )
  }),

  http.post('*/api/credits/grants', async ({ request }) => {
    await delay()
    if (!contractMode) return new HttpResponse(null, { status: 404 })
    const access = authorize(request, 'GERIR_ORGANIZACAO')
    if (access instanceof Response) return access
    const idempotencyKey = request.headers.get('Idempotency-Key') ?? ''
    if (!IDEMPOTENCY_KEY.test(idempotencyKey)) {
      return problem(400, 'DADOS_INVALIDOS', 'Dados inválidos.', [
        { field: 'idempotencyKey', message: 'cabeçalho Idempotency-Key obrigatório' },
      ])
    }
    const strip = ({ organizationId: _o, idempotencyKey: _k, ...grant }: StoredGrant) => grant
    const repeated = grants.find(
      (g) => g.organizationId === access.organizationId && g.idempotencyKey === idempotencyKey,
    )
    if (repeated) return HttpResponse.json(strip(repeated), { status: 200 })

    const body = (await request.json()) as { quantity?: number; justification?: string }
    const errors: NonNullable<ProblemDetail['errors']> = []
    const quantity = body.quantity ?? 0
    if (!Number.isInteger(quantity) || quantity < 1 || quantity > 1_000_000) {
      errors.push({ field: 'quantity', message: 'deve estar entre 1 e 1000000' })
    }
    const justification = body.justification?.trim() ?? ''
    if (!justification || justification.length > 500) {
      errors.push({ field: 'justification', message: 'obrigatória, com até 500 caracteres' })
    }
    if (errors.length > 0) return problem(400, 'DADOS_INVALIDOS', 'Dados inválidos.', errors)

    const grant: StoredGrant = {
      id: crypto.randomUUID(),
      organizationId: access.organizationId,
      idempotencyKey,
      quantity,
      justification,
      grantedBy: access.user.id,
      createdAt: new Date().toISOString(),
    }
    grants.push(grant)
    addCredits(access.organizationId, quantity)
    return HttpResponse.json(strip(grant), { status: 201 })
  }),
]
