import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'

import { setDisplayedOrganizationId } from '@/shared/api/active-organization'
import { customInstance, type ErrorType } from '@/shared/api/http'
import type { ProblemDetail } from '@/shared/api/problem-detail'

import { AUTH_ENDPOINTS } from './endpoints'
import type {
  ChangePasswordRequest,
  ConfirmEmailRequest,
  LoginRequest,
  PasswordResetConfirmRequest,
  PasswordResetRequest,
  RegisterByInvitationRequest,
  RegisterRequest,
  ResendConfirmationRequest,
  UpdateOabRegistrationsRequest,
  UpdateProfileRequest,
  User,
} from './types'

// Escrito à mão no formato do orval (funções + query keys + hooks).

/** Busca o token CSRF: o backend grava o cookie `XSRF-TOKEN`. */
export const getCsrf = (signal?: AbortSignal) =>
  customInstance<void>({
    url: AUTH_ENDPOINTS.csrf,
    method: 'GET',
    signal,
    skipGlobalErrorHandler: true,
  })

/** Garante o cookie CSRF sem quebrar a aplicação se o backend estiver fora do ar. */
export async function refreshCsrf() {
  try {
    await getCsrf()
  } catch {
    // O próximo POST falhará com 403 e o erro aparecerá no formulário.
  }
}

export const getMe = (signal?: AbortSignal) =>
  customInstance<User>({ url: AUTH_ENDPOINTS.me, method: 'GET', signal })

/** 204 sem corpo: o usuário vem depois, de `GET /api/me`. */
export const postLogin = (body: LoginRequest) =>
  customInstance<void>({ url: AUTH_ENDPOINTS.login, method: 'POST', data: body })

export const postLogout = () => customInstance<void>({ url: AUTH_ENDPOINTS.logout, method: 'POST' })

export const postRegister = (body: RegisterRequest) =>
  customInstance<User>({ url: AUTH_ENDPOINTS.register, method: 'POST', data: body })

export const postRegisterByInvitation = (body: RegisterByInvitationRequest) =>
  customInstance<User>({ url: AUTH_ENDPOINTS.registerByInvitation, method: 'POST', data: body })

export const postPasswordReset = (body: PasswordResetRequest) =>
  customInstance<void>({ url: AUTH_ENDPOINTS.passwordReset, method: 'POST', data: body })

export const postPasswordResetConfirm = (body: PasswordResetConfirmRequest) =>
  customInstance<void>({ url: AUTH_ENDPOINTS.passwordResetConfirm, method: 'POST', data: body })

/**
 * 204 confirma; 422 `TOKEN_INVALIDO` (inexistente, expirado ou usado). Sem os toasts globais:
 * a página `/confirmar-email` mostra todos os estados, inclusive erro de rede e 5xx.
 */
export const postConfirmEmail = (body: ConfirmEmailRequest) =>
  customInstance<void>({
    url: AUTH_ENDPOINTS.emailConfirmationConfirm,
    method: 'POST',
    data: body,
    skipGlobalErrorHandler: true,
  })

/** Sempre 202: a resposta não revela se o e-mail tem conta pendente. */
export const postResendConfirmation = (body: ResendConfirmationRequest) =>
  customInstance<void>({ url: AUTH_ENDPOINTS.emailConfirmationResend, method: 'POST', data: body })

/** Altera o nome e devolve o usuário atualizado. */
export const patchMe = (body: UpdateProfileRequest) =>
  customInstance<User>({ url: AUTH_ENDPOINTS.me, method: 'PATCH', data: body })

/**
 * 204. Senha atual errada: 422 `SENHA_ATUAL_INCORRETA`; muitas tentativas: 429. A sessão
 * continua, com outro ID, e as outras sessões do usuário são encerradas.
 */
export const putMePassword = (body: ChangePasswordRequest) =>
  customInstance<void>({ url: AUTH_ENDPOINTS.mePassword, method: 'PUT', data: body })

/** Substitui as inscrições do advogado e devolve o usuário atualizado. */
export const putMeOabRegistrations = (body: UpdateOabRegistrationsRequest) =>
  customInstance<User>({ url: AUTH_ENDPOINTS.meOabRegistrations, method: 'PUT', data: body })

export const getMeQueryKey = () => ['me'] as const

export type AuthError = ErrorType<ProblemDetail>

/** Usuário logado. 401 = sem sessão (sem nova tentativa). */
export function useMe() {
  return useQuery<User, AuthError>({
    queryKey: getMeQueryKey(),
    queryFn: ({ signal }) => getMe(signal),
    retry: false,
    staleTime: 5 * 60_000,
  })
}

export function useLogin() {
  const queryClient = useQueryClient()
  return useMutation<void, AuthError, LoginRequest>({
    mutationFn: postLogin,
    onSuccess: async () => {
      // O Spring troca o token CSRF após autenticar.
      await refreshCsrf()
      // Com o usuário na query ['me'], o <RedirectIfAuthenticated> sai do login.
      await queryClient.fetchQuery({
        queryKey: getMeQueryKey(),
        queryFn: ({ signal }) => getMe(signal),
      })
    },
  })
}

export function useLogout() {
  const queryClient = useQueryClient()
  return useMutation<void, AuthError, void>({
    mutationFn: postLogout,
    onSettled: async () => {
      queryClient.clear()
      setDisplayedOrganizationId(undefined)
      await refreshCsrf()
    },
  })
}

export function useRegister() {
  return useMutation<User, AuthError, RegisterRequest>({ mutationFn: postRegister })
}

export function useRegisterByInvitation() {
  return useMutation<User, AuthError, RegisterByInvitationRequest>({
    mutationFn: postRegisterByInvitation,
  })
}

export function usePasswordReset() {
  return useMutation<void, AuthError, PasswordResetRequest>({ mutationFn: postPasswordReset })
}

export function usePasswordResetConfirm() {
  return useMutation<void, AuthError, PasswordResetConfirmRequest>({
    mutationFn: postPasswordResetConfirm,
  })
}

export function useConfirmEmail() {
  return useMutation<void, AuthError, ConfirmEmailRequest>({ mutationFn: postConfirmEmail })
}

/** As respostas trazem o usuário atualizado: a query `['me']` recebe os dados sem nova consulta. */
function useUpdateMe<TBody>(mutationFn: (body: TBody) => Promise<User>) {
  const queryClient = useQueryClient()
  return useMutation<User, AuthError, TBody>({
    mutationFn,
    onSuccess: (user) => queryClient.setQueryData(getMeQueryKey(), user),
  })
}

export function useUpdateProfile() {
  return useUpdateMe(patchMe)
}

export function useUpdateOabRegistrations() {
  return useUpdateMe(putMeOabRegistrations)
}

export function useChangePassword() {
  return useMutation<void, AuthError, ChangePasswordRequest>({
    mutationFn: putMePassword,
    // A sessão ganha outro ID; como depois do login, busca o token CSRF de novo.
    onSuccess: () => refreshCsrf(),
  })
}

export function useResendConfirmation() {
  return useMutation<void, AuthError, ResendConfirmationRequest>({
    mutationFn: postResendConfirmation,
  })
}
