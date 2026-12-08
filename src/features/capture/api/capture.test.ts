import { renderHook, waitFor } from '@testing-library/react'
import { isAxiosError } from 'axios'
import { describe, expect, it } from 'vitest'

import type { RecordDetails } from '@/features/records'
import {
  failMockCapture,
  openMockSite,
  saveMockPart,
  setMockAutoRun,
} from '@/mocks/handlers/capture'
import { http } from '@/shared/api/http'
import { loginAsDemo, loginAsNewUser, sessionBalance } from '@/test/session'

import { useCaptureSocket } from '../hooks/useCaptureSocket'
import type { CreateCaptureRequest } from './types'
import { getCapture, postCapture, postStopCapture } from './capture'

const SITE = { title: 'Anúncio do imóvel', url: 'https://imobiliaria-exemplo.com.br/anuncio/4821' }
const TELA: CreateCaptureRequest = { type: 'TELA', ...SITE }
const VIDEO: CreateCaptureRequest = { type: 'VIDEO', ...SITE }

const key = () => crypto.randomUUID()

/** Status e código do erro da API, para comparar com `toMatchObject`. */
async function failure(promise: Promise<unknown>) {
  try {
    await promise
  } catch (error) {
    if (isAxiosError(error)) return { status: error.response?.status, ...error.response?.data }
    throw error
  }
  throw new Error('a requisição deveria ter falhado')
}

const record = async (id: string) => (await http.get<RecordDetails>(`/records/${id}`)).data

describe('API de captura (mocks)', () => {
  it('tela: cobra 1 crédito ao iniciar, salva a imagem e conclui o registro', async () => {
    setMockAutoRun(false)
    await loginAsDemo()
    const before = await sessionBalance()

    const created = await postCapture(TELA, key())
    expect(created).toMatchObject({
      type: 'TELA',
      state: 'INICIANDO',
      parts: 0,
      creditsDebited: 1,
      reason: null,
    })
    expect(await sessionBalance()).toBe(before - 1)
    // O registro existe desde o início.
    expect(await record(created.recordId)).toMatchObject({ status: 'EM_ANDAMENTO', files: [] })

    openMockSite(created.id)
    expect(await getCapture(created.id)).toMatchObject({ state: 'EM_ANDAMENTO' })
    saveMockPart(created.id)

    expect(await getCapture(created.id)).toMatchObject({ state: 'CONCLUIDA', parts: 1 })
    expect(await record(created.recordId)).toMatchObject({
      status: 'CONCLUIDO',
      files: [{ name: 'imagem-0001.png', kind: 'IMAGEM' }],
    })
  })

  it('a mesma Idempotency-Key devolve a mesma captura sem cobrar de novo', async () => {
    await loginAsDemo()
    const before = await sessionBalance()
    const idempotencyKey = key()

    const first = await postCapture(TELA, idempotencyKey)
    const again = await postCapture(TELA, idempotencyKey)

    expect(again.id).toBe(first.id)
    expect(await sessionBalance()).toBe(before - 1)
  })

  it('vídeo: cobra o 1º bloco, grava partes e conclui ao parar', async () => {
    setMockAutoRun(false)
    await loginAsDemo()
    const before = await sessionBalance()

    const capture = await postCapture(VIDEO, key())
    expect(capture.creditsDebited).toBe(2)
    openMockSite(capture.id)
    saveMockPart(capture.id)
    saveMockPart(capture.id)

    expect(await postStopCapture(capture.id)).toMatchObject({ state: 'EM_ANDAMENTO', parts: 2 })
    await waitFor(async () =>
      expect(await getCapture(capture.id)).toMatchObject({
        state: 'CONCLUIDA',
        reason: 'PARADA_PELO_USUARIO',
        parts: 3,
      }),
    )
    expect(await sessionBalance()).toBe(before - 2)
    expect(await record(capture.recordId)).toMatchObject({ status: 'CONCLUIDO', videoCount: 3 })
  })

  it('página que não abre: FALHOU com o crédito estornado', async () => {
    setMockAutoRun(false)
    await loginAsDemo()
    const before = await sessionBalance()

    const capture = await postCapture({ ...TELA, url: 'https://nao-abre.exemplo.com.br' }, key())
    openMockSite(capture.id)

    expect(await getCapture(capture.id)).toMatchObject({
      state: 'FALHOU',
      reason: 'PAGINA_NAO_ABRIU',
      creditsRefunded: 1,
    })
    expect(await sessionBalance()).toBe(before)
  })

  it('queda no meio: INTERROMPIDA, com as partes salvas no registro', async () => {
    setMockAutoRun(false)
    await loginAsDemo()
    const capture = await postCapture(VIDEO, key())
    openMockSite(capture.id)
    saveMockPart(capture.id)

    failMockCapture(capture.id)

    expect(await getCapture(capture.id)).toMatchObject({
      state: 'INTERROMPIDA',
      reason: 'FALHA_DO_MOTOR',
    })
    expect(await record(capture.recordId)).toMatchObject({ status: 'INTERROMPIDO', videoCount: 1 })
  })

  it('erros: dados inválidos, sem chave, endereço interno, sem vaga e sem saldo', async () => {
    await loginAsDemo()

    expect(
      await failure(postCapture({ type: 'TELA', title: ' ', url: 'imobiliaria.com.br' }, key())),
    ).toMatchObject({
      status: 400,
      code: 'DADOS_INVALIDOS',
      errors: [{ field: 'title' }, { field: 'url' }],
    })
    expect(await failure(postCapture(TELA, ''))).toMatchObject({ status: 400 })
    expect(
      await failure(postCapture({ ...TELA, url: 'http://192.168.0.1/admin' }, key())),
    ).toMatchObject({ status: 422, code: 'URL_NAO_PERMITIDA' })
    expect(
      await failure(
        http.post(
          '/captures',
          { ...TELA, url: 'https://sem-vaga.exemplo.com' },
          {
            headers: { 'Idempotency-Key': key() },
            skipGlobalErrorHandler: true,
          },
        ),
      ),
    ).toMatchObject({ status: 503, code: 'CAPACIDADE_DE_CAPTURA_ESGOTADA' })

    await loginAsNewUser('sem-saldo-captura@veridt.test')
    expect(await failure(postCapture(TELA, key()))).toMatchObject({
      status: 402,
      code: 'SALDO_INSUFICIENTE',
    })
  })

  it('a captura de outro usuário responde 404', async () => {
    await loginAsDemo()
    const capture = await postCapture(TELA, key())

    await loginAsNewUser('outra-pessoa@veridt.test')

    expect(await failure(getCapture(capture.id))).toMatchObject({
      status: 404,
      code: 'CAPTURA_NAO_ENCONTRADA',
    })
  })
})

describe('useCaptureSocket com o WebSocket simulado', () => {
  it('recebe quadros JPEG binários e avisa quando o servidor fecha com 4000', async () => {
    setMockAutoRun(false)
    await loginAsDemo()
    const capture = await postCapture(VIDEO, key())
    openMockSite(capture.id)
    let ended = 0

    const { result } = renderHook(() =>
      useCaptureSocket(capture.id, { enabled: true, onEnded: () => ended++ }),
    )

    await waitFor(() => expect(result.current.status).toBe('open'))
    await waitFor(() => expect(result.current.lastFrame).toBeInstanceOf(Blob))
    expect(result.current.send({ type: 'click', x: 10, y: 20 })).toBe(true)

    await postStopCapture(capture.id)

    await waitFor(() => expect(result.current.status).toBe('ended'))
    expect(ended).toBe(1)
    expect(result.current.send({ type: 'back' })).toBe(false)
  })
  it('ao desligar ou trocar de captura, não guarda o estado nem o quadro da anterior', async () => {
    setMockAutoRun(false)
    await loginAsDemo()
    const capture = await postCapture(VIDEO, key())
    openMockSite(capture.id)

    const { result, rerender } = renderHook(
      ({ id, enabled }: { id: string | undefined; enabled: boolean }) =>
        useCaptureSocket(id, { enabled }),
      { initialProps: { id: capture.id as string | undefined, enabled: true } },
    )
    await waitFor(() => expect(result.current.lastFrame).toBeInstanceOf(Blob))

    rerender({ id: capture.id, enabled: false })
    expect(result.current.status).toBe('closed')
    expect(result.current.lastFrame).toBeNull()

    rerender({ id: 'outra-captura', enabled: true })
    expect(result.current.status).toBe('connecting')
    expect(result.current.lastFrame).toBeNull()
  })
})
