/** Caminhos da API de registros. O relatório (`/report`) ainda não existe no backend. */
export const RECORDS_ENDPOINTS = {
  list: '/api/records',
  detail: (id: string) => `/api/records/${encodeURIComponent(id)}`,
  export: (id: string) => `/api/records/${encodeURIComponent(id)}/export`,
} as const
