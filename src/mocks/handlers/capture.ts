import { delay, http, HttpResponse, ws } from 'msw'

import {
  CAPTURE_ENDED_CLOSE_CODE,
  CAPTURE_PRICING,
  type Capture,
  type CaptureEndReason,
  type CaptureState,
  type CreateCaptureRequest,
} from '@/features/capture'

import { problem } from '../utils'
import { getSessionUser } from './auth'
import { addCredits, authorize, getBalance, spendCredits } from './organizations'
import { addMockRecord, attachMockRecordFile, endMockRecord } from './records'

/**
 * Backend de captura em memória, no contrato do módulo `capture` do backend: o crédito sai
 * ao iniciar, o registro existe desde o início, a tela termina sozinha e o vídeo grava
 * partes até o usuário parar. Ao terminar, o WebSocket fecha com o código 4000.
 *
 * Endereços de demonstração: `nao-abre` (a página não abre: `FALHOU`, crédito estornado),
 * `falha-gravacao` (o navegador cai 3 s depois de abrir: `INTERROMPIDA`), `sem-vaga`
 * (503 sem capacidade) e `localhost`/`192.168.`/`10.` (422 endereço não permitido).
 */

/** Tempo que o navegador remoto simulado leva para abrir a página. */
export const MOCK_LOAD_MS = 800
/** Duração de cada parte de vídeo nos mocks (no backend, 30 s). */
export const MOCK_PART_MS = 2_000
/** Partes por bloco cobrado nos mocks (no backend, 10 partes de 30 s = 5 min). */
export const MOCK_PARTS_PER_BLOCK = 5

/** Abertura e partes automáticas; os testes podem desligá-las e avançar na hora certa. */
let autoRun = true

/** JPEG 1×1 (cinza) para quando não há `OffscreenCanvas` (testes no jsdom). */
const TINY_JPEG =
  '/9j/4AAQSkZJRgABAQAAAQABAAD/2wBDAAgGBgcGBQgHBwcJCQgKDBQNDAsLDBkSEw8UHRofHh0aHBwgJC4nICIsIxwcKDcpLDAxNDQ0Hyc5PTgyPC4zNDL/wAALCAABAAEBAREA/8QAFAABAAAAAAAAAAAAAAAAAAAACf/EABQQAQAAAAAAAAAAAAAAAAAAAAD/2gAIAQEAAD8AKp//2Q=='

/** Intervalo mínimo entre quadros enviados em resposta à interação. */
const FRAME_INTERVAL_MS = 250
const FRAME_WIDTH = 1280
const FRAME_HEIGHT = 720

type Client = {
  send: (data: Blob) => void
  close: (code?: number, reason?: string) => void
}

type StoredCapture = Capture & {
  title: string
  ownerId: string
  ownerName: string
  organizationId: string
  idempotencyKey: string
}

const captures = new Map<string, StoredCapture>()
const clients = new Map<string, Set<Client>>()
const timers = new Set<ReturnType<typeof setTimeout>>()
let nextId = 1

export function resetCaptureMock() {
  autoRun = true
  for (const timer of timers) clearTimeout(timer)
  timers.clear()
  captures.clear()
  clients.clear()
  nextId = 1
}

function later(ms: number, fn: () => void) {
  const timer = setTimeout(() => {
    timers.delete(timer)
    fn()
  }, ms)
  timers.add(timer)
}

/** ID (UUID) da captura de número `n` nos mocks. */
export const mockCaptureId = (n: number) => `00000000-0000-4000-c000-${String(n).padStart(12, '0')}`

const isRunning = (capture: StoredCapture) =>
  capture.state === 'INICIANDO' || capture.state === 'EM_ANDAMENTO'

function base64ToBlob(base64: string) {
  const binary = atob(base64)
  const bytes = new Uint8Array(binary.length)
  for (let i = 0; i < binary.length; i++) bytes[i] = binary.charCodeAt(i)
  return new Blob([bytes], { type: 'image/jpeg' })
}

/** Desenha uma página de exemplo com o título, a URL e as partes; JPEG. */
async function renderFrame(capture: StoredCapture): Promise<Blob> {
  if (typeof OffscreenCanvas === 'undefined') return base64ToBlob(TINY_JPEG)
  const canvas = new OffscreenCanvas(FRAME_WIDTH, FRAME_HEIGHT)
  const ctx = canvas.getContext('2d')
  if (!ctx) return base64ToBlob(TINY_JPEG)
  ctx.fillStyle = '#fafafa'
  ctx.fillRect(0, 0, FRAME_WIDTH, FRAME_HEIGHT)
  ctx.fillStyle = '#1f2937'
  ctx.font = 'bold 34px sans-serif'
  ctx.fillText(new URL(capture.url).host, 64, 90)
  ctx.fillStyle = '#e5e7eb'
  ctx.fillRect(64, 140, 560, 420)
  ctx.fillStyle = '#4b5563'
  ctx.font = '22px sans-serif'
  ctx.fillText('Página de exemplo (mocks)', 230, 360)
  ctx.fillStyle = '#111827'
  ctx.font = '600 30px sans-serif'
  ctx.fillText(capture.title.slice(0, 40), 680, 180)
  ctx.fillStyle = '#374151'
  ctx.font = '20px monospace'
  ctx.fillText(capture.url.slice(0, 52), 680, 230)
  ctx.font = '18px monospace'
  ctx.fillText(`${new Date().toISOString().slice(11, 19)} UTC · ${capture.parts} partes`, 680, 270)
  return canvas.convertToBlob({ type: 'image/jpeg', quality: 0.8 })
}

async function sendFrame(capture: StoredCapture) {
  if (capture.state !== 'EM_ANDAMENTO' || capture.type !== 'VIDEO') return
  const frame = await renderFrame(capture)
  for (const client of clients.get(capture.id) ?? []) client.send(frame)
}

/** Encerra a captura: estado final, registro encerrado e WebSocket fechado com 4000. */
function end(capture: StoredCapture, state: CaptureState, reason: CaptureEndReason | null) {
  if (!isRunning(capture)) return
  capture.state = state
  capture.reason = reason
  capture.finishedAt = new Date().toISOString()
  endMockRecord(capture.recordId, state === 'CONCLUIDA' ? 'CONCLUIDO' : 'INTERROMPIDO')
  for (const client of clients.get(capture.id) ?? []) {
    client.close(CAPTURE_ENDED_CLOSE_CODE, 'CAPTURA_ENCERRADA')
  }
  clients.delete(capture.id)
}

function refund(capture: StoredCapture, credits: number) {
  addCredits(capture.organizationId, credits)
  capture.creditsRefunded += credits
}

/** Salva uma parte: a imagem (a tela termina) ou um trecho de vídeo (cobra o bloco seguinte). */
function savePart(capture: StoredCapture) {
  if (capture.state !== 'EM_ANDAMENTO') return
  capture.parts++
  const video = capture.type === 'VIDEO'
  attachMockRecordFile(capture.recordId, {
    name: video ? `video-${String(capture.parts).padStart(4, '0')}.ts` : 'imagem-0001.png',
    kind: video ? 'VIDEO' : 'IMAGEM',
    sizeBytes: video ? 3_800_000 : 1_200_000,
    capturedAt: new Date().toISOString(),
  })
  if (!video) {
    end(capture, 'CONCLUIDA', null)
    return
  }
  void sendFrame(capture)
  // A parte seguinte abre um bloco novo: cobra no início dele; sem saldo, termina.
  if (capture.parts % MOCK_PARTS_PER_BLOCK === 0) {
    if (!spendCredits(capture.organizationId, CAPTURE_PRICING.videoBlockCredits)) {
      end(capture, 'CONCLUIDA', 'SALDO_ESGOTADO')
      return
    }
    capture.creditsDebited += CAPTURE_PRICING.videoBlockCredits
  }
  if (autoRun) later(MOCK_PART_MS, () => savePart(capture))
}

/** Termina de abrir a página: `EM_ANDAMENTO`, ou `FALHOU` com estorno (`nao-abre`). */
function finishLoading(capture: StoredCapture) {
  if (capture.state !== 'INICIANDO') return
  if (capture.url.includes('nao-abre')) {
    refund(capture, capture.creditsDebited)
    end(capture, 'FALHOU', 'PAGINA_NAO_ABRIU')
    return
  }
  capture.state = 'EM_ANDAMENTO'
  if (capture.type === 'VIDEO') void sendFrame(capture)
  if (!autoRun) return
  if (capture.type === 'TELA') later(300, () => savePart(capture))
  else later(MOCK_PART_MS, () => savePart(capture))
  if (capture.url.includes('falha-gravacao')) later(3_000, () => failMockCapture(capture.id))
}

/** Testes: `false` deixa as capturas novas em `INICIANDO` e sem partes até o teste avançar. */
export function setMockAutoRun(value: boolean) {
  autoRun = value
}

/** Testes: termina de abrir a página de uma captura na hora. */
export function openMockSite(id: string) {
  const capture = captures.get(id)
  if (capture) finishLoading(capture)
}

/** Testes: salva uma parte na hora (na tela, conclui). */
export function saveMockPart(id: string) {
  const capture = captures.get(id)
  if (capture) savePart(capture)
}

/** Simula a queda do navegador: `INTERROMPIDA` com as partes salvas (ou `FALHOU` sem nenhuma). */
export function failMockCapture(id: string) {
  const capture = captures.get(id)
  if (!capture || !isRunning(capture)) return
  if (capture.parts === 0) {
    refund(capture, capture.creditsDebited)
    end(capture, 'FALHOU', 'FALHA_DO_MOTOR')
  } else {
    end(capture, 'INTERROMPIDA', 'FALHA_DO_MOTOR')
  }
}

function toCapture(stored: StoredCapture): Capture {
  const {
    title: _t,
    ownerId: _o,
    ownerName: _n,
    organizationId: _g,
    idempotencyKey: _k,
    ...capture
  } = stored
  return capture
}

const unauthenticated = () => problem(401, 'NAO_AUTENTICADO', 'Autenticação necessária.')
const notFound = () => problem(404, 'CAPTURA_NAO_ENCONTRADA', 'Captura não encontrada.')

/** A captura do usuário na organização ativa, ou a resposta de erro adequada. */
function ownCapture(request: Request, id: unknown): StoredCapture | Response {
  const access = authorize(request, 'CRIAR_REGISTROS')
  if (access instanceof Response) return access
  const capture = captures.get(String(id))
  return capture &&
    capture.ownerId === access.user.id &&
    capture.organizationId === access.organizationId
    ? capture
    : notFound()
}

function isValidUrl(value: string) {
  return /^https?:\/\/\S+$/.test(value)
}

function isInternalUrl(value: string) {
  const host = new URL(value).hostname
  return (
    host === 'localhost' ||
    host.startsWith('127.') ||
    host.startsWith('10.') ||
    host.startsWith('192.168.') ||
    host === '169.254.169.254'
  )
}

const socket = ws.link('*/api/captures/:id/live')

export const captureHandlers = [
  http.post('*/api/captures', async ({ request }) => {
    await delay()
    const access = authorize(request, 'CRIAR_REGISTROS')
    if (access instanceof Response) return access
    const { user, organizationId } = access

    const idempotencyKey = request.headers.get('Idempotency-Key') ?? ''
    if (!/^[A-Za-z0-9_-]{1,100}$/.test(idempotencyKey)) {
      return problem(400, 'DADOS_INVALIDOS', 'Cabeçalho Idempotency-Key obrigatório.')
    }
    const repeated = [...captures.values()].find(
      (c) => c.ownerId === user.id && c.idempotencyKey === idempotencyKey,
    )
    if (repeated) return HttpResponse.json(toCapture(repeated), { status: 200 })

    const body = (await request.json()) as Partial<CreateCaptureRequest>
    const title = body.title?.trim() ?? ''
    const url = body.url?.trim() ?? ''
    const errors = []
    if (body.type !== 'TELA' && body.type !== 'VIDEO') {
      errors.push({ field: 'type', message: 'Escolha TELA ou VIDEO.' })
    }
    if (!title || title.length > 150) {
      errors.push({ field: 'title', message: 'Informe o título do registro.' })
    }
    if (!isValidUrl(url)) {
      errors.push({ field: 'url', message: 'Informe um endereço válido, com http:// ou https://.' })
    }
    if (errors.length) return problem(400, 'DADOS_INVALIDOS', 'Dados inválidos.', errors)
    const type = body.type!

    if (isInternalUrl(url)) {
      return problem(422, 'URL_NAO_PERMITIDA', 'Endereço não permitido para captura.')
    }
    if (url.includes('sem-vaga')) {
      return problem(
        503,
        'CAPACIDADE_DE_CAPTURA_ESGOTADA',
        'Todas as capturas simultâneas estão em uso. Tente de novo em instantes.',
      )
    }

    const cost =
      type === 'TELA' ? CAPTURE_PRICING.screenshotCredits : CAPTURE_PRICING.videoBlockCredits
    if (getBalance(organizationId) < cost || !spendCredits(organizationId, cost)) {
      return problem(402, 'SALDO_INSUFICIENTE', 'Saldo de créditos insuficiente.')
    }

    const startedAt = new Date().toISOString()
    const record = addMockRecord({
      organizationId,
      title,
      url,
      startedAt,
      responsible: user.fullName,
    })
    const capture: StoredCapture = {
      id: mockCaptureId(nextId++),
      recordId: record.id,
      type,
      state: 'INICIANDO',
      url,
      parts: 0,
      creditsDebited: cost,
      creditsRefunded: 0,
      reason: null,
      startedAt,
      finishedAt: null,
      title,
      ownerId: user.id,
      ownerName: user.fullName,
      organizationId,
      idempotencyKey,
    }
    captures.set(capture.id, capture)
    if (autoRun) later(MOCK_LOAD_MS, () => finishLoading(capture))

    return HttpResponse.json(toCapture(capture), { status: 202 })
  }),

  http.get('*/api/captures/:id', async ({ request, params }) => {
    await delay(100)
    if (!getSessionUser()) return unauthenticated()
    const capture = ownCapture(request, params.id)
    return capture instanceof Response ? capture : HttpResponse.json(toCapture(capture))
  }),

  http.post('*/api/captures/:id/stop', async ({ request, params }) => {
    await delay(150)
    const capture = ownCapture(request, params.id)
    if (capture instanceof Response) return capture
    // Parar fecha a parte em andamento e conclui logo depois; a resposta ainda é o estado atual.
    if (capture.type === 'VIDEO' && capture.state === 'EM_ANDAMENTO') {
      later(400, () => {
        if (capture.state !== 'EM_ANDAMENTO') return
        savePartWithoutContinuing(capture)
        end(capture, 'CONCLUIDA', 'PARADA_PELO_USUARIO')
      })
    }
    return HttpResponse.json(toCapture(capture), { status: 202 })
  }),

  socket.addEventListener('connection', ({ client, params }) => {
    const capture = captures.get(String(params.id))
    // No backend, o handshake responde 404; aqui, a conexão fecha sem o código 4000.
    if (!capture || !isRunning(capture)) {
      client.close(1008, 'CAPTURA_NAO_ENCONTRADA')
      return
    }
    const set = clients.get(capture.id) ?? new Set<Client>()
    set.add(client)
    clients.set(capture.id, set)
    void sendFrame(capture)

    // Ação do usuário: a "página" responde com um quadro novo, no máximo um a cada
    // FRAME_INTERVAL_MS (gerar um JPEG por mensagem travava a aba).
    let lastFrameAt = 0
    client.addEventListener('message', () => {
      const now = Date.now()
      if (now - lastFrameAt < FRAME_INTERVAL_MS) return
      lastFrameAt = now
      void sendFrame(capture)
    })
    client.addEventListener('close', () => set.delete(client))
  }),
]

/** A última parte, ao parar: salva sem agendar a próxima nem cobrar bloco novo. */
function savePartWithoutContinuing(capture: StoredCapture) {
  capture.parts++
  attachMockRecordFile(capture.recordId, {
    name: `video-${String(capture.parts).padStart(4, '0')}.ts`,
    kind: 'VIDEO',
    sizeBytes: 1_900_000,
    capturedAt: new Date().toISOString(),
  })
}
