import { formatNumber } from '@/shared/lib/format'

import type { CaptureType } from '../types'

/**
 * Custos padrão do backend (`veridt.capture.*`). O backend não expõe uma rota de preço:
 * se a instalação mudar esses valores, mude aqui também. Quem decide é sempre o
 * backend; um 402 vale mesmo que o saldo na tela pareça suficiente.
 */
export const CAPTURE_PRICING = {
  /** Créditos da captura de tela, debitados ao iniciar. */
  screenshotCredits: 1,
  /** Créditos de cada bloco de vídeo, debitados no início do bloco. */
  videoBlockCredits: 2,
  /** Duração do bloco cobrado, em minutos. */
  videoBlockMinutes: 5,
  /** Duração máxima da gravação, em minutos. */
  maxVideoMinutes: 60,
} as const

/** Créditos necessários para iniciar uma captura do tipo (o vídeo cobra o 1º bloco ao iniciar). */
export const startCost = (type: CaptureType) =>
  type === 'TELA' ? CAPTURE_PRICING.screenshotCredits : CAPTURE_PRICING.videoBlockCredits

export const formatCredits = (n: number) => `${formatNumber(n)} ${n === 1 ? 'crédito' : 'créditos'}`

/** "1 crédito" ou "2 créditos a cada 5 min". */
export function describeCost(type: CaptureType) {
  return type === 'TELA'
    ? formatCredits(CAPTURE_PRICING.screenshotCredits)
    : `${formatCredits(CAPTURE_PRICING.videoBlockCredits)} a cada ${CAPTURE_PRICING.videoBlockMinutes} min`
}
