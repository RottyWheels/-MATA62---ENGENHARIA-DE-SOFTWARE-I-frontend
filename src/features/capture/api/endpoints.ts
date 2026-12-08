/** Caminhos da API de captura (README do backend, seção "API"). */
const capture = (id: string) => `/api/captures/${encodeURIComponent(id)}`

export const CAPTURE_ENDPOINTS = {
  create: '/api/captures',
  detail: capture,
  stop: (id: string) => `${capture(id)}/stop`,
  /** WebSocket da captura ao vivo (autenticado pelo cookie `SESSION`). */
  live: (id: string) => `${capture(id)}/live`,
} as const
