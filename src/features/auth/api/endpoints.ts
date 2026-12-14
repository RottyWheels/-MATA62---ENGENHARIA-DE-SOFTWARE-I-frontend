/** Caminhos da API de autenticação e do perfil (backend, módulo `identity`). */
export const AUTH_ENDPOINTS = {
  csrf: '/api/auth/csrf',
  login: '/api/auth/login',
  logout: '/api/auth/logout',
  register: '/api/auth/register',
  registerByInvitation: '/api/auth/register/invitation',
  passwordReset: '/api/auth/password-reset',
  passwordResetConfirm: '/api/auth/password-reset/confirm',
  emailConfirmationConfirm: '/api/auth/email-confirmation/confirm',
  emailConfirmationResend: '/api/auth/email-confirmation/resend',
  me: '/api/me',
  mePassword: '/api/me/password',
  meOabRegistrations: '/api/me/oab-registrations',
} as const
