import axios, { isAxiosError, type AxiosError, type AxiosRequestConfig } from 'axios'
import { toast } from 'sonner'

import {
  getDisplayedOrganizationId,
  notifyStaleOrganization,
  ORGANIZATION_HEADER,
  setDisplayedOrganizationId,
} from './active-organization'
import { queryClient } from './query-client'

/**
 * Instância Axios única da aplicação.
 *
 * Autenticação por cookie de sessão (Spring Session) na mesma origem:
 * nada de token em localStorage/sessionStorage. O Axios lê o cookie
 * `XSRF-TOKEN` e envia o cabeçalho `X-XSRF-TOKEN` nas requisições.
 */
export const http = axios.create({
  baseURL: '/api',
  withCredentials: true,
  xsrfCookieName: 'XSRF-TOKEN',
  xsrfHeaderName: 'X-XSRF-TOKEN',
  headers: { Accept: 'application/json, application/problem+json' },
})

declare module 'axios' {
  interface AxiosRequestConfig {
    /** Desliga os toasts/redirecionamentos globais do interceptor. */
    skipGlobalErrorHandler?: boolean
  }
}

/**
 * Rotas sem papel em que o cabeçalho não faz sentido: a lista e a troca da organização ativa
 * (é por ali que uma aba desatualizada se corrige) e a criação de escritório. Membros e
 * convites (`/organizations/active/...`) exigem papel e precisam do cabeçalho nas escritas.
 */
const WITHOUT_ORGANIZATION_HEADER = new Set(['/organizations', '/organizations/active'])

http.interceptors.request.use((config) => {
  const id = getDisplayedOrganizationId()
  const path = config.url?.replace(/^\/api/, '').replace(/[?#].*$/, '') ?? ''
  if (id && !WITHOUT_ORGANIZATION_HEADER.has(path)) {
    config.headers.set(ORGANIZATION_HEADER, id)
  }
  return config
})

export const LOGIN_PATH = '/login'

type UnauthorizedHandler = (redirectTo: string) => void

let onUnauthorized: UnauthorizedHandler = (redirectTo) => {
  window.location.assign(redirectTo)
}

/** O router registra aqui sua navegação, para redirecionar sem recarregar a página. */
export function setUnauthorizedHandler(handler: UnauthorizedHandler) {
  onUnauthorized = handler
}

/**
 * Endpoints em que o 401 é esperado e tratado por quem chamou:
 * `/me` (sem sessão → RequireAuth redireciona) e `/auth/*` (ex.: credenciais inválidas).
 */
function isAuthEndpoint(url: string | undefined) {
  if (!url) return false
  const path = url.replace(/^\/api/, '')
  return path === '/me' || path.startsWith('/auth/')
}

/** Monta `/login?redirect=<rota atual>` (sem redirect para `/` ou para o próprio login). */
export function buildLoginRedirect(location: Pick<Location, 'pathname' | 'search' | 'hash'>) {
  const current = `${location.pathname}${location.search}${location.hash}`
  if (location.pathname === LOGIN_PATH || current === '/') return LOGIN_PATH
  return `${LOGIN_PATH}?redirect=${encodeURIComponent(current)}`
}

/**
 * 403 de regra de negócio, tratados pela tela, e não o 403 de CSRF/permissão (`ACESSO_NEGADO`).
 * Ex.: login com a senha certa e o e-mail ainda não confirmado.
 */
const HANDLED_FORBIDDEN_CODES = new Set(['EMAIL_NAO_CONFIRMADO'])

/** 5xx previstos, que a tela explica sozinha (sem o aviso genérico de erro no servidor). */
const HANDLED_SERVER_CODES = new Set(['CAPACIDADE_DE_CAPTURA_ESGOTADA', 'PAGAMENTO_INDISPONIVEL'])

function errorCode(data: unknown) {
  if (typeof data !== 'object' || data === null || !('code' in data)) return undefined
  return typeof data.code === 'string' ? data.code : undefined
}

export function handleHttpError(error: unknown) {
  if (!isAxiosError(error) || error.config?.skipGlobalErrorHandler) return
  if (axios.isCancel(error)) return

  const status = error.response?.status

  if (status === 401) {
    if (isAuthEndpoint(error.config?.url)) return
    queryClient.clear()
    setDisplayedOrganizationId(undefined)
    if (window.location.pathname !== LOGIN_PATH) {
      onUnauthorized(buildLoginRedirect(window.location))
    }
    return
  }

  const code = errorCode(error.response?.data)

  // Pelo código, com qualquer status: o backend ainda não define este erro.
  if (code === 'ORGANIZACAO_ATIVA_ALTERADA') {
    notifyStaleOrganization('changed')
    return
  }

  if (status === 403) {
    if (code && HANDLED_FORBIDDEN_CODES.has(code)) return
    // Sem permissão não é sessão expirada: ninguém é deslogado.
    if (code === 'PERMISSAO_NEGADA') {
      toast.error('Sem permissão', {
        id: 'http-403',
        description: 'Seu papel na organização ativa não permite esta ação.',
      })
      notifyStaleOrganization('permission')
      return
    }
    toast.error('Acesso negado', {
      id: 'http-403',
      description: 'Você não tem permissão para realizar esta ação.',
    })
    return
  }

  if (code && HANDLED_SERVER_CODES.has(code)) return

  if (status === undefined || status >= 500) {
    toast.error('Algo deu errado', {
      id: 'http-generic',
      description:
        status === undefined
          ? 'Não foi possível conectar ao servidor. Verifique sua conexão.'
          : 'Erro inesperado no servidor. Tente novamente em instantes.',
    })
  }
}

/** Num download (`responseType: 'blob'`), o JSON de erro chega como Blob: converte de volta. */
async function readBlobError(error: unknown) {
  if (!isAxiosError(error) || !error.response) return
  const data: unknown = error.response.data
  if (!(data instanceof Blob) || !data.type.includes('json')) return
  try {
    error.response.data = JSON.parse(await data.text())
  } catch {
    // Corpo ilegível: segue como erro sem `code`.
  }
}

http.interceptors.response.use(
  (response) => response,
  async (error: unknown) => {
    await readBlobError(error)
    handleHttpError(error)
    return Promise.reject(error)
  },
)

/**
 * Mutator usado pelo orval (`orval.config.ts`): recebe a config da requisição
 * gerada e devolve apenas o corpo da resposta. Os caminhos do OpenAPI já vêm
 * com `/api`; como a instância usa `baseURL: '/api'`, o prefixo é removido aqui.
 */
export const customInstance = <T>(
  config: AxiosRequestConfig,
  options?: AxiosRequestConfig,
): Promise<T> =>
  http<T>({ ...config, ...options, url: config.url?.replace(/^\/api(?=\/|$)/, '') }).then(
    ({ data }) => data,
  )

/** Tipos auxiliares no formato esperado pelo orval. */
export type ErrorType<E> = AxiosError<E>
export type BodyType<B> = B
