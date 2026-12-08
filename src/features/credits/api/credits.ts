import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'

import { isAxiosError } from 'axios'

import { customInstance, type ErrorType } from '@/shared/api/http'
import type { ProblemDetail } from '@/shared/api/problem-detail'

import { CREDITS_ENDPOINTS } from './endpoints'
import type {
  Balance,
  ContractGrant,
  ContractGrantRequest,
  CreditsMode,
  CreditPackage,
  Payment,
  PaymentPage,
  PaymentSimulationRequest,
  PaymentStatus,
  PurchaseRequest,
} from './types'

// Escrito à mão no formato do orval (funções + query keys + hooks).

export type CreditsError = ErrorType<ProblemDetail>

export const getPackages = (signal?: AbortSignal) =>
  customInstance<CreditPackage[]>({ url: CREDITS_ENDPOINTS.packages, method: 'GET', signal })

export const getBalance = (signal?: AbortSignal) =>
  customInstance<Balance>({ url: CREDITS_ENDPOINTS.balance, method: 'GET', signal })

/** 422 na compra de uma instalação por contrato: os créditos são concedidos pelo administrador. */
export const PURCHASE_UNAVAILABLE = 'COMPRA_INDISPONIVEL'

/** 503: o provedor de pagamento não respondeu e nada foi cobrado; repetir com a mesma chave tenta de novo. */
export const PAYMENT_UNAVAILABLE = 'PAGAMENTO_INDISPONIVEL'

/**
 * Cria a compra. O `Idempotency-Key` (obrigatório) evita pedido duplicado se a requisição for
 * repetida: a mesma chave devolve o mesmo pedido, com 200 em vez de 201. Os dois são sucesso.
 */
export const postPurchase = (body: PurchaseRequest, idempotencyKey: string) =>
  customInstance<Payment>({
    url: CREDITS_ENDPOINTS.purchases,
    method: 'POST',
    data: body,
    headers: { 'Idempotency-Key': idempotencyKey },
  })

export const getPayment = (id: string, signal?: AbortSignal) =>
  customInstance<Payment>({ url: CREDITS_ENDPOINTS.payment(id), method: 'GET', signal })

/** Pedidos da organização ativa (`size` até 50), do mais recente para o mais antigo. Histórico do perfil. */
export const getPayments = (params: { page?: number; size?: number }, signal?: AbortSignal) =>
  customInstance<PaymentPage>({ url: CREDITS_ENDPOINTS.payments, method: 'GET', params, signal })

/**
 * Aprova ou recusa o próprio pedido sem provedor. Só existe no backend de desenvolvimento
 * (`PAYMENT_SIMULATION_ENABLED=true`). O caminho fica aqui, e não em `CREDITS_ENDPOINTS`, para
 * sair do bundle de produção junto com a função.
 */
export const postPaymentSimulation = (id: string, body: PaymentSimulationRequest) =>
  customInstance<Payment>({
    url: `${CREDITS_ENDPOINTS.payment(id)}/simulation`,
    method: 'POST',
    data: body,
  })

export const getPackagesQueryKey = () => ['credits', 'packages'] as const
export const getBalanceQueryKey = () => ['credits', 'balance'] as const
export const getPaymentQueryKey = (id: string) => ['credits', 'payments', id] as const
export const getPaymentsQueryKey = (params: { page?: number; size?: number }) =>
  ['credits', 'payments', 'list', params] as const

export function usePackages() {
  return useQuery<CreditPackage[], CreditsError>({
    queryKey: getPackagesQueryKey(),
    queryFn: ({ signal }) => getPackages(signal),
    staleTime: 10 * 60_000,
  })
}

/** Saldo de créditos da organização ativa. */
export function useBalance() {
  return useQuery<Balance, CreditsError>({
    queryKey: getBalanceQueryKey(),
    queryFn: ({ signal }) => getBalance(signal),
  })
}

/** Histórico de compras da organização ativa (uma página). */
export function usePayments(params: { page?: number; size?: number }) {
  return useQuery<PaymentPage, CreditsError>({
    queryKey: getPaymentsQueryKey(params),
    queryFn: ({ signal }) => getPayments(params, signal),
  })
}

export function usePurchase() {
  return useMutation<Payment, CreditsError, { body: PurchaseRequest; idempotencyKey: string }>({
    mutationFn: ({ body, idempotencyKey }) => postPurchase(body, idempotencyKey),
  })
}

/** Intervalo de consulta do status enquanto o pagamento estiver pendente. */
export const PAYMENT_POLL_MS = 3_000

const FINAL_STATUSES: ReadonlySet<string> = new Set<PaymentStatus>([
  'APROVADO',
  'RECUSADO',
  'EXPIRADO',
])

/**
 * Só os status conhecidos como finais param a consulta. `PENDENTE` e um status desconhecido
 * (ex.: um valor novo do backend) continuam sendo consultados.
 */
export const isFinalStatus = (status: string | undefined) =>
  status !== undefined && FINAL_STATUSES.has(status)

/**
 * Acompanha um pagamento: consulta a cada {@link PAYMENT_POLL_MS} enquanto estiver
 * pendente e, ao aprovar, atualiza o saldo de créditos.
 */
export function usePayment(id: string | undefined) {
  const queryClient = useQueryClient()
  return useQuery<Payment, CreditsError>({
    queryKey: getPaymentQueryKey(id ?? ''),
    queryFn: async ({ signal }) => {
      const payment = await getPayment(id ?? '', signal)
      if (payment.status === 'APROVADO') {
        await queryClient.invalidateQueries({ queryKey: getBalanceQueryKey() })
      }
      return payment
    },
    enabled: !!id,
    refetchInterval: (query) => (isFinalStatus(query.state.data?.status) ? false : PAYMENT_POLL_MS),
  })
}

/**
 * Simulação de desenvolvimento. Depois dela, a consulta do pedido é refeita: é o `usePayment`
 * que vê o `APROVADO` e atualiza o saldo, como faria com um pagamento real.
 */
export function useSimulatePayment(id: string) {
  const queryClient = useQueryClient()
  return useMutation<Payment, CreditsError, boolean>({
    mutationFn: (approved) => postPaymentSimulation(id, { approved }),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: getPaymentQueryKey(id) }),
  })
}

export const getGrants = (signal?: AbortSignal) =>
  customInstance<ContractGrant[]>({ url: CREDITS_ENDPOINTS.grants, method: 'GET', signal })

/** Exige `Idempotency-Key`: repetir a chave devolve a mesma concessão (200). */
export const postGrant = (body: ContractGrantRequest, idempotencyKey: string) =>
  customInstance<ContractGrant>({
    url: CREDITS_ENDPOINTS.grants,
    method: 'POST',
    data: body,
    headers: { 'Idempotency-Key': idempotencyKey },
  })

export const getGrantsQueryKey = () => ['credits', 'grants'] as const

/** As 50 concessões mais recentes da organização ativa (só existe numa instalação por contrato). */
export function useGrants() {
  return useQuery<ContractGrant[], CreditsError>({
    queryKey: getGrantsQueryKey(),
    queryFn: ({ signal }) => getGrants(signal),
    staleTime: 60_000,
  })
}

/**
 * O modo é da instalação, não da organização: a chave fica fora do que a troca de organização
 * zera (`installation`), para o menu e a página não piscarem a cada troca.
 */
export const getCreditsModeQueryKey = () => ['installation', 'credits-mode'] as const

/**
 * `GET /api/credits/grants` só existe por contrato. 404 é uma instalação que vende créditos;
 * resposta ou 403 (a rota existe, o papel é que não permite) é contrato. Outras falhas (5xx,
 * rede) não dizem o modo: a consulta falha e tenta de novo. Sem toasts globais: é uma sondagem
 * feita em toda tela, a pessoa não pediu nada.
 */
export async function probeCreditsMode(signal?: AbortSignal): Promise<CreditsMode> {
  try {
    await customInstance<unknown>({
      url: CREDITS_ENDPOINTS.grants,
      method: 'GET',
      signal,
      skipGlobalErrorHandler: true,
    })
    return 'CONTRATO'
  } catch (error) {
    const status = isAxiosError(error) ? error.response?.status : undefined
    if (status === 404) return 'COMPRA'
    if (status === 403) return 'CONTRATO'
    throw error
  }
}

export function useCreditsModeQuery() {
  return useQuery<CreditsMode, CreditsError>({
    queryKey: getCreditsModeQueryKey(),
    queryFn: ({ signal }) => probeCreditsMode(signal),
    staleTime: Infinity,
  })
}

/** Modo da instalação; `undefined` enquanto consulta ou se a consulta falhou. */
export function useCreditsMode(): CreditsMode | undefined {
  return useCreditsModeQuery().data
}

export function useGrantCredits() {
  const queryClient = useQueryClient()
  return useMutation<
    ContractGrant,
    CreditsError,
    { body: ContractGrantRequest; idempotencyKey: string }
  >({
    mutationFn: ({ body, idempotencyKey }) => postGrant(body, idempotencyKey),
    onSuccess: async () => {
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: getGrantsQueryKey() }),
        queryClient.invalidateQueries({ queryKey: getBalanceQueryKey() }),
      ])
    },
  })
}
