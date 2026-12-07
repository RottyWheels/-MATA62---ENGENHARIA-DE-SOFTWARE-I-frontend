import type { RecordStatus } from '../api/types'

/** Rótulo de cada status, como aparece na tela e no filtro. */
export const RECORD_STATUS_LABEL: Record<RecordStatus, string> = {
  EM_ANDAMENTO: 'Em andamento',
  CONCLUIDO: 'Concluído',
  INTERROMPIDO: 'Interrompido',
}

/** Ordem dos status no filtro. */
export const RECORD_STATUSES: RecordStatus[] = ['CONCLUIDO', 'EM_ANDAMENTO', 'INTERROMPIDO']

/** Cores do selo: cada status também tem a palavra, a cor nunca está sozinha. */
export const RECORD_STATUS_CLASS: Record<RecordStatus, string> = {
  CONCLUIDO: 'bg-accent text-accent-foreground',
  EM_ANDAMENTO: 'bg-blue-100 text-blue-900',
  INTERROMPIDO: 'bg-red-100 text-red-800',
}

export function isRecordStatus(value: string | null): value is RecordStatus {
  return value !== null && value in RECORD_STATUS_LABEL
}

/** `127` → `#000127` */
export const formatRecordNumber = (number: number) => `#${String(number).padStart(6, '0')}`
