/** Caminhos da API de registros (README do backend, seção "API"). */
export const RECORDS_ENDPOINTS = {
  list: '/api/records',
  detail: (id: string) => `/api/records/${encodeURIComponent(id)}`,
  export: (id: string) => `/api/records/${encodeURIComponent(id)}/export`,
  /** PDF do registro ancorado; antes da ancoragem, 409 `RELATORIO_PENDENTE`. */
  report: (id: string) => `/api/records/${encodeURIComponent(id)}/report`,
} as const
