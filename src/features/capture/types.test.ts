import { describe, expect, it } from 'vitest'

import { captureSocketUrl } from './hooks/useCaptureSocket'
import { describeCost, startCost } from './lib/pricing'
import { describeEnding } from './lib/reasons'
import { isFinalCaptureState } from './types'

describe('protocolo da captura', () => {
  it('monta a URL do WebSocket em /api, na mesma origem', () => {
    expect(captureSocketUrl('abc', { protocol: 'http:', host: 'localhost:5173' })).toBe(
      'ws://localhost:5173/api/captures/abc/live',
    )
    expect(captureSocketUrl('a b', { protocol: 'https:', host: 'veridt.test' })).toBe(
      'wss://veridt.test/api/captures/a%20b/live',
    )
  })

  it('sabe quando a captura terminou', () => {
    expect(
      ['CONCLUIDA', 'INTERROMPIDA', 'FALHOU'].every((s) => isFinalCaptureState(s as never)),
    ).toBe(true)
    expect(isFinalCaptureState('INICIANDO')).toBe(false)
    expect(isFinalCaptureState('EM_ANDAMENTO')).toBe(false)
    expect(isFinalCaptureState(null)).toBe(false)
  })

  it('cobra 1 crédito pela tela e 2 a cada bloco de 5 min pelo vídeo', () => {
    expect(startCost('TELA')).toBe(1)
    expect(startCost('VIDEO')).toBe(2)
    expect(describeCost('TELA')).toBe('1 crédito')
    expect(describeCost('VIDEO')).toBe('2 créditos a cada 5 min')
  })

  it('explica cada motivo de fim', () => {
    const video = { type: 'VIDEO' as const }
    expect(describeEnding({ ...video, state: 'FALHOU', reason: 'PAGINA_NAO_ABRIU' })).toMatchObject(
      {
        title: 'Não foi possível abrir a página',
        problem: true,
      },
    )
    expect(
      describeEnding({ ...video, state: 'CONCLUIDA', reason: 'SALDO_ESGOTADO' }),
    ).toMatchObject({
      title: 'Os créditos acabaram',
      problem: false,
    })
    expect(describeEnding({ ...video, state: 'CONCLUIDA', reason: 'DURACAO_MAXIMA' }).title).toBe(
      'Duração máxima atingida',
    )
    expect(
      describeEnding({ ...video, state: 'INTERROMPIDA', reason: 'REINICIO_DO_SISTEMA' }).title,
    ).toBe('O sistema reiniciou durante a captura')
    expect(
      describeEnding({ ...video, state: 'INTERROMPIDA', reason: 'FALHA_DO_MOTOR' }).description,
    ).toMatch(/partes já salvas/)
    expect(describeEnding({ type: 'TELA', state: 'CONCLUIDA', reason: null }).title).toBe(
      'Tela capturada',
    )
    // Código novo do backend: mensagem pelo estado.
    expect(describeEnding({ ...video, state: 'FALHOU', reason: 'OUTRO_MOTIVO' }).title).toBe(
      'A captura falhou',
    )
  })
})
