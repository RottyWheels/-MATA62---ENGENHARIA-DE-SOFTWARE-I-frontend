// API pública da feature de autenticação (módulo `identity` do backend, REQ 01–04).
// As páginas não são exportadas aqui: o router as carrega sob demanda (lazy).

export { getMeQueryKey, refreshCsrf, useLogout, useMe } from './api/auth'
export { authLinkClass } from './lib/styles'
export { AUTH_ENDPOINTS } from './api/endpoints'
export type {
  ChangePasswordRequest,
  ConfirmEmailRequest,
  LoginRequest,
  OabRegistration,
  OabRegistrationType,
  PasswordResetConfirmRequest,
  PasswordResetRequest,
  RegisterRequest,
  ResendConfirmationRequest,
  UpdateOabRegistrationsRequest,
  UpdateProfileRequest,
  User,
  UserType,
} from './api/types'
export { AuthCard } from './components/AuthCard'
export { ChangePasswordForm } from './components/ChangePasswordForm'
export { EditNameForm } from './components/EditNameForm'
export { EditOabRegistrationsForm } from './components/EditOabRegistrationsForm'
export { RedirectIfAuthenticated } from './components/RedirectIfAuthenticated'
export { INVITE_ONLY_REGISTRATION, RegisterForm } from './components/RegisterForm'
export { RequireAuth } from './components/RequireAuth'
