import { delay, http, HttpResponse } from 'msw'

import type {
  Page,
  RecordDetails,
  RecordFile,
  RecordFileKind,
  RecordStatus,
  RecordSummary,
} from '@/features/records'

import { problem } from '../utils'
import { authorize, MOCK_DEMO_PERSONAL_ID, MOCK_OFFICE_ID } from './organizations'

/**
 * Backend de registros em memória, como o módulo `records` do backend. Os registros são da
 * organização: a pessoal do demo tem 25 (números 104 a 128), o escritório tem 2 (201 e 202)
 * e as demais começam vazias.
 */

const HOUR = 3_600_000
const DAY = 24 * HOUR

/** Quanto tempo um registro "em andamento" dos mocks leva para concluir. */
export const MOCK_PROCESSING_MS = 20_000

/** ID (UUID) do registro de exemplo com este número. */
export const mockRecordId = (number: number) =>
  `00000000-0000-4000-b000-${String(number).padStart(12, '0')}`

type StoredRecord = RecordSummary & {
  responsible: string
  files: RecordFile[]
  organizationId: string
  readyAt?: number
  corrupted?: boolean
}

type NewFile = Pick<RecordFile, 'name' | 'kind' | 'sizeBytes' | 'capturedAt'>

const SAMPLES: Array<[string, string]> = [
  ['Anúncio do imóvel da Rua das Flores', 'https://imobiliaria-exemplo.com.br/anuncio/4821'],
  ['Publicação ofensiva em rede social', 'https://rede-exemplo.com/post/88213'],
  ['Termos de uso da loja virtual', 'https://loja-exemplo.com.br/termos'],
  ['Avaliação negativa do restaurante', 'https://avaliacoes-exemplo.com/r/552'],
  ['Página de preços do concorrente', 'https://concorrente-exemplo.com/precos'],
  ['Comentário em notícia', 'https://jornal-exemplo.com.br/noticia/301'],
  ['Perfil falso usando a marca', 'https://rede-exemplo.com/marca.oficial'],
  ['Contrato publicado no site', 'https://empresa-exemplo.com.br/contrato'],
]

let records: StoredRecord[] = []

/** SHA-256 de mentira, mas estável: 64 dígitos hexadecimais derivados do texto. */
function fakeSha256(text: string) {
  let hash = 0x811c9dc5
  let out = ''
  for (let round = 0; out.length < 64; round++) {
    for (const char of `${text}#${round}`) {
      hash ^= char.charCodeAt(0)
      hash = Math.imul(hash, 0x01000193) >>> 0
    }
    out += hash.toString(16).padStart(8, '0')
  }
  return out.slice(0, 64)
}

function withHashes(id: string, url: string, files: NewFile[]): RecordFile[] {
  return files.map((file, index) => ({
    ...file,
    position: index + 1,
    pageUrl: url,
    sha256: fakeSha256(`${id}/${file.name}`),
  }))
}

function sampleFiles(start: number): NewFile[] {
  const file = (name: string, kind: RecordFileKind, sizeBytes: number, offset: number) => ({
    name,
    kind,
    sizeBytes,
    capturedAt: new Date(start + offset).toISOString(),
  })
  return [
    file('captura-01.png', 'IMAGEM', 1_250_000, 27_000),
    file('captura-02.png', 'IMAGEM', 1_120_000, 196_000),
    file('video-navegacao.mp4', 'VIDEO', 40_300_000, 217_000),
  ]
}

function sample(
  organizationId: string,
  number: number,
  index: number,
  status: RecordStatus,
  now: number,
): StoredRecord {
  const [title, url] = SAMPLES[index % SAMPLES.length]!
  const start = now - index * 1.3 * DAY - 2 * HOUR
  const id = mockRecordId(number)
  return {
    id,
    number,
    title: index < SAMPLES.length ? title : `${title} (${Math.floor(index / SAMPLES.length) + 1})`,
    url,
    status,
    startedAt: new Date(start).toISOString(),
    finishedAt: status === 'EM_ANDAMENTO' ? null : new Date(start + 217_000).toISOString(),
    responsible: 'Usuária Demo',
    organizationId,
    // Interrompido: só as partes já salvas.
    files: withHashes(id, url, sampleFiles(start).slice(0, status === 'INTERROMPIDO' ? 1 : 3)),
    ...(status === 'EM_ANDAMENTO' && { readyAt: now + MOCK_PROCESSING_MS }),
  }
}

export function resetRecordsMock() {
  const now = Date.now()
  records = [
    ...Array.from({ length: 25 }, (_, index) =>
      sample(
        MOCK_DEMO_PERSONAL_ID,
        128 - index,
        index,
        index === 0 ? 'EM_ANDAMENTO' : index === 3 || index === 14 ? 'INTERROMPIDO' : 'CONCLUIDO',
        now,
      ),
    ),
    sample(MOCK_OFFICE_ID, 202, 1, 'CONCLUIDO', now),
    sample(MOCK_OFFICE_ID, 201, 2, 'CONCLUIDO', now),
  ]
}
resetRecordsMock()

/** Conclui na hora um registro em andamento (útil em testes). */
export function completeMockRecord(id: string) {
  const record = records.find((r) => r.id === id)
  if (!record || record.status !== 'EM_ANDAMENTO') return
  record.status = 'CONCLUIDO'
  record.finishedAt = new Date().toISOString()
  delete record.readyAt
}

/** Testes: a exportação deste registro passa a falhar na verificação de integridade. */
export function corruptMockRecord(id: string) {
  const record = records.find((r) => r.id === id)
  if (record) record.corrupted = true
}

/**
 * Cria o registro de uma captura que começou: fica `EM_ANDAMENTO`, sem arquivos, até a
 * captura terminar ({@link attachMockRecordFile} e {@link endMockRecord}).
 */
export function addMockRecord(input: {
  organizationId: string
  title: string
  url: string
  startedAt: string
  responsible: string
}) {
  const number = Math.max(0, ...records.map((r) => r.number)) + 1
  const id = mockRecordId(number)
  records.unshift({ ...input, id, number, status: 'EM_ANDAMENTO', finishedAt: null, files: [] })
  return { id, number }
}

/** Anexa um arquivo salvo pela captura ao registro dela. */
export function attachMockRecordFile(id: string, file: NewFile) {
  const record = records.find((r) => r.id === id)
  if (!record) return
  const [stored] = withHashes(id, record.url, [file])
  record.files.push({ ...stored!, position: record.files.length + 1 })
}

/** Encerra o registro quando a captura termina (interrompido mantém as partes salvas). */
export function endMockRecord(id: string, status: 'CONCLUIDO' | 'INTERROMPIDO') {
  const record = records.find((r) => r.id === id)
  if (!record || record.status !== 'EM_ANDAMENTO') return
  record.status = status
  record.finishedAt = new Date().toISOString()
  delete record.readyAt
}

function recordsOf(organizationId: string) {
  const now = Date.now()
  for (const record of records) {
    if (record.readyAt !== undefined && record.readyAt <= now) completeMockRecord(record.id)
  }
  return records.filter((r) => r.organizationId === organizationId)
}

function toSummary(r: StoredRecord): RecordSummary {
  const { id, number, title, url, status, startedAt, finishedAt } = r
  return { id, number, title, url, status, startedAt, finishedAt }
}

function toDetails(record: StoredRecord): RecordDetails {
  const { files, responsible } = record
  const imageCount = files.filter((f) => f.kind === 'IMAGEM').length
  return {
    ...toSummary(record),
    responsible,
    dataTypes: [...new Set(files.map((f) => f.kind))],
    imageCount,
    videoCount: files.length - imageCount,
    files,
  }
}

const STATUSES: RecordStatus[] = ['EM_ANDAMENTO', 'CONCLUIDO', 'INTERROMPIDO']

const notFound = () => problem(404, 'REGISTRO_NAO_ENCONTRADO', 'Registro não encontrado.')

/** ZIP vazio válido (só o registro de fim do diretório central). */
const EMPTY_ZIP = new Uint8Array([
  0x50, 0x4b, 0x05, 0x06, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0,
])

export const recordsHandlers = [
  http.get('*/api/records', async ({ request }) => {
    await delay(200)
    const access = authorize(request, 'CONSULTAR_REGISTROS')
    if (access instanceof Response) return access

    const params = new URL(request.url).searchParams
    const page = Math.max(0, Number(params.get('page') ?? 0) || 0)
    const size = Math.min(50, Math.max(1, Number(params.get('size') ?? 20) || 20))
    const status = params.get('status')
    const q = params.get('q')?.trim().toLowerCase()
    const from = params.get('from')

    if (status && !STATUSES.includes(status as RecordStatus)) {
      return problem(400, 'DADOS_INVALIDOS', 'Dados inválidos.', [
        { field: 'status', message: 'Status desconhecido.' },
      ])
    }

    const filtered = recordsOf(access.organizationId)
      .filter((r) => !status || r.status === status)
      .filter((r) => !q || r.title.toLowerCase().includes(q) || r.url.toLowerCase().includes(q))
      .filter((r) => !from || r.startedAt >= from)
      .sort((a, b) => b.startedAt.localeCompare(a.startedAt))

    const body: Page<RecordSummary> = {
      content: filtered.slice(page * size, page * size + size).map(toSummary),
      page,
      size,
      totalElements: filtered.length,
      totalPages: Math.ceil(filtered.length / size),
    }
    return HttpResponse.json(body)
  }),

  http.get('*/api/records/:id', async ({ params, request }) => {
    await delay(150)
    const access = authorize(request, 'CONSULTAR_REGISTROS')
    if (access instanceof Response) return access
    const record = recordsOf(access.organizationId).find((r) => r.id === params.id)
    return record ? HttpResponse.json(toDetails(record)) : notFound()
  }),

  http.get('*/api/records/:id/export', async ({ params, request }) => {
    await delay(300)
    const access = authorize(request, 'EXPORTAR_REGISTROS')
    if (access instanceof Response) return access
    const record = recordsOf(access.organizationId).find((r) => r.id === params.id)
    if (!record) return notFound()
    if (record.status === 'EM_ANDAMENTO') {
      return problem(409, 'REGISTRO_EM_ANDAMENTO', 'O registro ainda está em andamento.')
    }
    if (record.corrupted) {
      return problem(
        422,
        'INTEGRIDADE_VIOLADA',
        'Um arquivo do registro não confere com o hash registrado.',
      )
    }
    const filename = `registro-${String(record.number).padStart(6, '0')}.zip`
    return new HttpResponse(EMPTY_ZIP, {
      headers: {
        'Content-Type': 'application/zip',
        'Content-Disposition': `attachment; filename="${filename}"`,
      },
    })
  }),
]
