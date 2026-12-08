import { keepPreviousData, useQuery } from '@tanstack/react-query'

import { customInstance, http, type ErrorType } from '@/shared/api/http'
import type { ProblemDetail } from '@/shared/api/problem-detail'
import { filenameFromDisposition } from '@/shared/lib/download'

import { RECORDS_ENDPOINTS } from './endpoints'
import type { Page, RecordDetails, RecordStatus, RecordSummary, RecordsQuery } from './types'

// Escrito à mão no formato do orval (funções + query keys + hooks).

export type RecordsError = ErrorType<ProblemDetail>

export const getRecords = (query: RecordsQuery, signal?: AbortSignal) =>
  customInstance<Page<RecordSummary>>({
    url: RECORDS_ENDPOINTS.list,
    method: 'GET',
    params: query,
    signal,
  })

export const getRecord = (id: string, signal?: AbortSignal) =>
  customInstance<RecordDetails>({ url: RECORDS_ENDPOINTS.detail(id), method: 'GET', signal })

/** Baixa o ZIP do registro; `filename` vem do `Content-Disposition`. */
export async function getRecordExport(id: string, signal?: AbortSignal) {
  const response = await http.get<Blob>(RECORDS_ENDPOINTS.export(id).replace(/^\/api/, ''), {
    responseType: 'blob',
    signal,
  })
  const header = response.headers['content-disposition'] as string | undefined
  return { blob: response.data, filename: filenameFromDisposition(header) }
}

/** Baixa o relatório em PDF do registro ancorado; `filename` vem do `Content-Disposition`. */
export async function getRecordReport(id: string, signal?: AbortSignal) {
  const response = await http.get<Blob>(RECORDS_ENDPOINTS.report(id).replace(/^\/api/, ''), {
    responseType: 'blob',
    signal,
  })
  const header = response.headers['content-disposition'] as string | undefined
  return { blob: response.data, filename: filenameFromDisposition(header) }
}

/** 409: o registro ainda não foi ancorado, e o relatório só é gerado depois. */
export const REPORT_PENDING = 'RELATORIO_PENDENTE'
/** 422: um arquivo (ou o relatório) não confere com o hash registrado. */
export const INTEGRITY_VIOLATION = 'INTEGRIDADE_VIOLADA'

export const getRecordsQueryKey = (query: RecordsQuery = {}) => ['records', 'list', query] as const
export const getRecordQueryKey = (id: string) => ['records', 'detail', id] as const

export function useRecords(query: RecordsQuery) {
  return useQuery<Page<RecordSummary>, RecordsError>({
    queryKey: getRecordsQueryKey(query),
    queryFn: ({ signal }) => getRecords(query, signal),
    // Mantém a página anterior na tela enquanto a próxima carrega.
    placeholderData: keepPreviousData,
  })
}

/** Intervalo de consulta enquanto o registro ainda não terminou. */
export const RECORD_POLL_MS = 5_000

/** Intervalo de consulta enquanto a ancoragem está pendente (pode demorar sem rede). */
export const ANCHORING_POLL_MS = 15_000

export const isRecordPending = (status: RecordStatus | undefined) => status === 'EM_ANDAMENTO'

/**
 * Detalhes de um registro; consulta de novo enquanto ele estiver em andamento ou com a
 * ancoragem pendente. `poll: false` mantém os dados sem novas consultas (painel fechando).
 */
export function useRecord(id: string | undefined, { poll = true }: { poll?: boolean } = {}) {
  return useQuery<RecordDetails, RecordsError>({
    queryKey: getRecordQueryKey(id ?? ''),
    queryFn: ({ signal }) => getRecord(id ?? '', signal),
    enabled: !!id,
    refetchInterval: (query) => {
      const data = query.state.data
      if (!poll || !data) return false
      if (isRecordPending(data.status)) return RECORD_POLL_MS
      return data.anchoring === 'PENDENTE' ? ANCHORING_POLL_MS : false
    },
  })
}
