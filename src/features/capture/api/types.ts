/**
 * Contrato HTTP da captura (REQ 08 a 11), conforme o módulo `capture` do backend.
 * O WebSocket da captura ao vivo fica em `../types.ts`.
 */

import type { CaptureEndReason, CaptureState, CaptureType } from '../types'

export type CreateCaptureRequest = {
  type: CaptureType
  /** Até 150 caracteres. */
  title: string
  /** Endereço completo, com `http://` ou `https://`. */
  url: string
}

/**
 * Estado da captura. O registro (`recordId`) existe desde o início: as partes salvas
 * aparecem nele mesmo se a captura for interrompida.
 */
export type Capture = {
  id: string
  recordId: string
  type: CaptureType
  state: CaptureState
  url: string
  /** Partes já salvas (a imagem, na tela; os trechos de vídeo, na gravação). */
  parts: number
  creditsDebited: number
  creditsRefunded: number
  /** Motivo do fim; `null` enquanto a captura roda. */
  reason: CaptureEndReason | null
  /** ISO 8601 (UTC). */
  startedAt: string
  /** ISO 8601 (UTC); `null` enquanto a captura roda. */
  finishedAt: string | null
}
