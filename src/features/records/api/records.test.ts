import { describe, expect, it } from 'vitest'

import { completeMockRecord, mockRecordId } from '@/mocks/handlers/records'
import { loginAsDemo, loginAsNewUser } from '@/test/session'

import { getRecord, getRecordExport, getRecords, isRecordPending } from './records'

describe('API de registros (mocks)', () => {
  it('pagina do mais recente para o mais antigo', async () => {
    await loginAsDemo()

    const first = await getRecords({ page: 0, size: 10 })
    const last = await getRecords({ page: 2, size: 10 })

    expect(first).toMatchObject({ page: 0, size: 10, totalElements: 25, totalPages: 3 })
    expect(first.content).toHaveLength(10)
    expect(last.content).toHaveLength(5)
    const dates = first.content.map((r) => r.startedAt)
    expect([...dates].sort().reverse()).toEqual(dates)
  })

  it('filtra por status e busca no título e na URL', async () => {
    await loginAsDemo()

    const failed = await getRecords({ status: 'INTERROMPIDO' })
    expect(failed.totalElements).toBe(2)
    expect(failed.content.every((r) => r.status === 'INTERROMPIDO')).toBe(true)

    const byUrl = await getRecords({ q: 'LOJA-EXEMPLO' })
    expect(byUrl.totalElements).toBeGreaterThan(0)
    expect(byUrl.content.every((r) => r.url.includes('loja-exemplo'))).toBe(true)

    const nothing = await getRecords({ q: 'não existe' })
    expect(nothing).toMatchObject({ totalElements: 0, content: [] })
  })

  it('conclui um registro em andamento', async () => {
    await loginAsDemo()
    const [latest] = (await getRecords({ size: 1 })).content
    expect(latest).toMatchObject({ number: 128, status: 'EM_ANDAMENTO', finishedAt: null })
    expect(isRecordPending(latest!.status)).toBe(true)

    completeMockRecord(latest!.id)
    const done = await getRecord(latest!.id)
    expect(done).toMatchObject({ status: 'CONCLUIDO', imageCount: 2, videoCount: 1 })
    expect(done.files.every((f) => /^[0-9a-f]{64}$/.test(f.sha256))).toBe(true)
  })

  it('baixa o ZIP com o nome do Content-Disposition', async () => {
    await loginAsDemo()

    const { blob, filename } = await getRecordExport(mockRecordId(127))

    expect(filename).toBe('registro-000127.zip')
    expect(blob.size).toBeGreaterThan(0)
  })

  it('lê o `code` do erro mesmo num download', async () => {
    await loginAsDemo()

    await expect(getRecordExport(mockRecordId(999))).rejects.toMatchObject({
      response: { status: 404, data: { code: 'REGISTRO_NAO_ENCONTRADO' } },
    })
  })

  it('conta nova não tem registros', async () => {
    await loginAsNewUser('nova@veridt.test')

    expect(await getRecords({})).toMatchObject({ totalElements: 0, content: [] })
  })
})
