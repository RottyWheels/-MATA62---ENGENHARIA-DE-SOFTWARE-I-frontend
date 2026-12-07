/**
 * Contrato de registros (REQ 12, 13 e 15), conforme o módulo `records` do backend.
 * Escrito no formato que o orval geraria.
 */

/**
 * `EM_ANDAMENTO`: a captura não terminou. `INTERROMPIDO`: a captura parou antes de
 * concluir; as partes já salvas continuam acessíveis.
 */
export type RecordStatus = 'EM_ANDAMENTO' | 'CONCLUIDO' | 'INTERROMPIDO'

export type RecordFileKind = 'IMAGEM' | 'VIDEO'

export type RecordSummary = {
  /** UUID, usado nas rotas. */
  id: string
  /** Número sequencial, mostrado como `#000127`. */
  number: number
  title: string
  /** Endereço registrado. */
  url: string
  status: RecordStatus
  /** ISO 8601 (UTC). */
  startedAt: string
  /** ISO 8601 (UTC); `null` enquanto o registro está em andamento. */
  finishedAt: string | null
}

export type RecordFile = {
  position: number
  name: string
  kind: RecordFileKind
  sizeBytes: number
  /** SHA-256 em hexadecimal. */
  sha256: string
  pageUrl: string
  /** ISO 8601 (UTC). */
  capturedAt: string
}

export type RecordDetails = RecordSummary & {
  /** Nome de quem fez o registro. */
  responsible: string
  dataTypes: RecordFileKind[]
  imageCount: number
  videoCount: number
  files: RecordFile[]
}

/** Página no formato do Spring Data (`Page<T>`); `page` começa em 0. */
export type Page<T> = {
  content: T[]
  page: number
  size: number
  totalElements: number
  totalPages: number
}

export type RecordsQuery = {
  page?: number
  size?: number
  status?: RecordStatus
  /** Busca no título e na URL. */
  q?: string
  /** Início do período, ISO 8601. */
  from?: string
}
