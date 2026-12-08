import { screen, waitFor, within } from '@testing-library/react'
import { http, HttpResponse } from 'msw'
import { toast } from 'sonner'
import { beforeEach, describe, expect, it, vi } from 'vitest'

import {
  anchorMockRecord,
  corruptMockRecord,
  MOCK_PENDING_ANCHOR_NUMBER,
  mockRecordId,
} from '@/mocks/handlers/records'
import { server } from '@/mocks/server'
import { http as api } from '@/shared/api/http'
import { saveBlob } from '@/shared/lib/download'
import { renderRoutes } from '@/test/render'
import { loginAsDemo } from '@/test/session'
import { MOCK_INSTITUTION_ID } from '@/mocks/handlers/organizations'

import { RecordsPage } from './RecordsPage'

vi.mock(import('@/shared/lib/download'), async (importOriginal) => ({
  ...(await importOriginal()),
  saveBlob: vi.fn(),
}))

const routes = [
  // Como em src/app/routes.tsx: uma rota só, com o id opcional.
  { path: '/registros/:id?', element: <RecordsPage /> },
  { path: '/capturas/nova', element: <p>novo registro</p> },
]

type User = ReturnType<typeof renderRoutes>['user']

const rows = () => screen.getAllByRole('row').slice(1)

async function chooseOption(user: User, label: string, option: string) {
  await user.click(screen.getByRole('combobox', { name: label }))
  await user.click(within(screen.getByRole('listbox')).getByRole('option', { name: option }))
}

describe('RecordsPage', () => {
  beforeEach(async () => {
    await loginAsDemo()
  })

  it('lista os registros mais recentes e pagina', async () => {
    const { user, router } = renderRoutes(routes, '/registros')

    expect(await screen.findByText('Mostrando 1–10 de 25 registros')).toBeInTheDocument()
    expect(rows()).toHaveLength(10)
    expect(within(rows()[0]!).getByText('Em andamento')).toBeInTheDocument()

    await user.click(screen.getByRole('button', { name: 'Página 3' }))

    expect(await screen.findByText('Mostrando 21–25 de 25 registros')).toBeInTheDocument()
    expect(rows()).toHaveLength(5)
    expect(router.state.location.search).toBe('?pagina=3')
    expect(screen.getByRole('button', { name: 'Próxima' })).toBeDisabled()
  })

  it('filtra por status e guarda o filtro na URL', async () => {
    const { user, router } = renderRoutes(routes, '/registros?pagina=2')
    await screen.findByText('Mostrando 11–20 de 25 registros')

    await chooseOption(user, 'Status', 'Interrompido')

    expect(await screen.findByText('Mostrando 1–2 de 2 registros')).toBeInTheDocument()
    expect(rows().every((row) => within(row).queryByText('Interrompido'))).toBe(true)
    // Mudar o filtro volta para a primeira página.
    expect(router.state.location.search).toBe('?status=INTERROMPIDO')
  })

  it('busca pelo título ou pela URL depois de uma pausa na digitação', async () => {
    const { user, router } = renderRoutes(routes, '/registros')
    await screen.findByText('Mostrando 1–10 de 25 registros')

    await user.type(screen.getByRole('searchbox', { name: 'Buscar' }), 'loja-exemplo')

    await waitFor(() => expect(router.state.location.search).toBe('?q=loja-exemplo'))
    await waitFor(() =>
      expect(rows().every((row) => within(row).queryByText('loja-exemplo.com.br'))).toBe(true),
    )
  })

  it('sem resultado no filtro, oferece limpar os filtros', async () => {
    const { user, router } = renderRoutes(routes, '/registros?q=nada-encontrado')

    expect(
      await screen.findByText('Nenhum registro encontrado com esses filtros'),
    ).toBeInTheDocument()
    await user.click(screen.getByRole('button', { name: 'Limpar filtros' }))

    expect(await screen.findByText('Mostrando 1–10 de 25 registros')).toBeInTheDocument()
    expect(router.state.location.search).toBe('')
    expect(screen.getByRole('searchbox', { name: 'Buscar' })).toHaveValue('')
  })

  it('conta sem registros vê o convite para o primeiro registro', async () => {
    server.use(
      http.get('*/api/records', () =>
        HttpResponse.json({ content: [], page: 0, size: 10, totalElements: 0, totalPages: 0 }),
      ),
    )
    const { user } = renderRoutes(routes, '/registros')

    expect(
      await screen.findByText('A organização ativa ainda não tem registros'),
    ).toBeInTheDocument()
    await user.click(await screen.findByRole('link', { name: 'Fazer o primeiro registro' }))
    expect(await screen.findByText('novo registro')).toBeInTheDocument()
  })

  it('mostra o erro e tenta de novo', { timeout: 10_000 }, async () => {
    let fail = true
    server.use(
      http.get('*/api/records', () =>
        fail ? HttpResponse.json({ status: 500 }, { status: 500 }) : undefined,
      ),
    )
    const { user } = renderRoutes(routes, '/registros')

    // A consulta tenta mais duas vezes antes de desistir (1 s + 2 s).
    expect(
      await screen.findByText('Não foi possível carregar os registros', {}, { timeout: 5_000 }),
    ).toBeInTheDocument()
    fail = false
    await user.click(screen.getByRole('button', { name: 'Tentar novamente' }))

    expect(await screen.findByText('Mostrando 1–10 de 25 registros')).toBeInTheDocument()
  })
})

describe('Painel de detalhes do registro', () => {
  beforeEach(async () => {
    await loginAsDemo()
    vi.mocked(saveBlob).mockClear()
  })

  it('abre pela lista com os hashes e fecha voltando para os mesmos filtros', async () => {
    const { user, router } = renderRoutes(routes, '/registros?status=CONCLUIDO')
    await screen.findByText(/de 22 registros/)

    await user.click(within(rows()[0]!).getByRole('link', { name: /Ver detalhes/ }))

    const sheet = await screen.findByRole('dialog', { name: /Registro #/ })
    expect(await within(sheet).findByText('Integridade dos arquivos (SHA-256)')).toBeInTheDocument()
    expect(within(sheet).getAllByRole('button', { name: /Copiar hash de/ })).toHaveLength(3)
    expect(within(sheet).getByText('3 (2 imagens, 1 vídeo)')).toBeInTheDocument()

    await user.keyboard('{Escape}')

    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument())
    expect(router.state.location.pathname).toBe('/registros')
    expect(router.state.location.search).toBe('?status=CONCLUIDO')
  })

  it('por link direto, fechar leva para a lista', async () => {
    const { user, router } = renderRoutes(routes, `/registros/${mockRecordId(127)}`)
    const sheet = await screen.findByRole('dialog', { name: 'Registro #000127' })
    await within(sheet).findByText('Publicação ofensiva em rede social')

    await user.click(within(sheet).getByRole('button', { name: 'Fechar' }))

    await waitFor(() => expect(router.state.location.pathname).toBe('/registros'))
  })

  it('registro em andamento: relatório e exportação desativados', async () => {
    renderRoutes(routes, `/registros/${mockRecordId(128)}`)
    const sheet = await screen.findByRole('dialog', { name: 'Registro #000128' })

    expect(within(sheet).getByText('Registro em andamento')).toBeInTheDocument()
    expect(within(sheet).getByRole('button', { name: 'Gerar relatório' })).toBeDisabled()
    expect(await within(sheet).findByRole('button', { name: 'Exportar ZIP' })).toBeDisabled()
  })

  it('registro interrompido pode ser exportado', async () => {
    renderRoutes(routes, `/registros/${mockRecordId(125)}`)
    const sheet = await screen.findByRole('dialog', { name: 'Registro #000125' })

    expect(within(sheet).getByText('Registro interrompido')).toBeInTheDocument()
    expect(await within(sheet).findByRole('button', { name: 'Exportar ZIP' })).toBeEnabled()
  })

  it('registro inexistente (ou de outra organização)', async () => {
    renderRoutes(routes, `/registros/${mockRecordId(202)}`)

    expect(await screen.findByText('Registro não encontrado')).toBeInTheDocument()
  })

  it('ancorado: mostra quando, baixa o relatório em PDF e o .zip com as provas', async () => {
    const { user } = renderRoutes(routes, `/registros/${mockRecordId(127)}`)
    const sheet = await screen.findByRole('dialog', { name: 'Registro #000127' })

    expect(await within(sheet).findByText('Ancorado')).toBeInTheDocument()
    expect(within(sheet).getByText(/as provas da ancoragem/)).toBeInTheDocument()
    await user.click(within(sheet).getByRole('button', { name: 'Gerar relatório' }))
    await waitFor(() =>
      expect(saveBlob).toHaveBeenCalledWith(expect.any(Blob), 'relatorio-000127.pdf'),
    )

    await user.click(within(sheet).getByRole('button', { name: 'Exportar ZIP' }))
    await waitFor(() =>
      expect(saveBlob).toHaveBeenCalledWith(expect.any(Blob), 'registro-000127.zip'),
    )
  })

  it('ancoragem pendente: relatório desativado e aviso de que o .zip vem sem as provas', async () => {
    const { user } = renderRoutes(routes, `/registros/${mockRecordId(MOCK_PENDING_ANCHOR_NUMBER)}`)
    const sheet = await screen.findByRole('dialog', { name: /Registro #000126/ })

    expect(await within(sheet).findByText('Pendente')).toBeInTheDocument()
    expect(within(sheet).getByRole('button', { name: 'Gerar relatório' })).toBeDisabled()
    expect(within(sheet).getByText(/Disponível depois da ancoragem/)).toBeInTheDocument()
    expect(within(sheet).getByText(/não o relatório nem as provas/)).toBeInTheDocument()
    // O .zip continua disponível antes da ancoragem.
    await user.click(within(sheet).getByRole('button', { name: 'Exportar ZIP' }))
    await waitFor(() => expect(saveBlob).toHaveBeenCalled())
  })

  it('o painel vê a ancoragem chegar e libera o relatório', async () => {
    const id = mockRecordId(MOCK_PENDING_ANCHOR_NUMBER)
    const { queryClient } = renderRoutes(routes, `/registros/${id}`)
    const sheet = await screen.findByRole('dialog', { name: /Registro #000126/ })
    await within(sheet).findByText('Pendente')

    anchorMockRecord(id)
    await queryClient.invalidateQueries({ queryKey: ['records', 'detail', id] })

    expect(await within(sheet).findByText('Ancorado')).toBeInTheDocument()
    expect(within(sheet).getByRole('button', { name: 'Gerar relatório' })).toBeEnabled()
  })

  it('RELATORIO_PENDENTE do backend avisa e recarrega a ancoragem', async () => {
    server.use(
      http.get('*/api/records/:id/report', () =>
        HttpResponse.json(
          { status: 409, code: 'RELATORIO_PENDENTE', message: 'Pendente.', errors: [] },
          { status: 409 },
        ),
      ),
    )
    const info = vi.spyOn(toast, 'info')
    const { user } = renderRoutes(routes, `/registros/${mockRecordId(127)}`)
    const sheet = await screen.findByRole('dialog', { name: 'Registro #000127' })

    await user.click(await within(sheet).findByRole('button', { name: 'Gerar relatório' }))

    await waitFor(() =>
      expect(info).toHaveBeenCalledWith('Relatório ainda não disponível', expect.anything()),
    )
    expect(saveBlob).not.toHaveBeenCalled()
  })

  it('relatório com integridade violada bloqueia os downloads', async () => {
    corruptMockRecord(mockRecordId(127))
    const { user } = renderRoutes(routes, `/registros/${mockRecordId(127)}`)
    const sheet = await screen.findByRole('dialog', { name: 'Registro #000127' })

    await user.click(await within(sheet).findByRole('button', { name: 'Gerar relatório' }))

    expect(await within(sheet).findByText('Integridade violada')).toBeInTheDocument()
    expect(within(sheet).getByRole('button', { name: 'Gerar relatório' })).toBeDisabled()
    expect(within(sheet).getByRole('button', { name: 'Exportar ZIP' })).toBeDisabled()
  })

  it('integridade violada é um erro grave, sem tentar de novo', async () => {
    corruptMockRecord(mockRecordId(127))
    const { user } = renderRoutes(routes, `/registros/${mockRecordId(127)}`)
    const sheet = await screen.findByRole('dialog', { name: 'Registro #000127' })

    await user.click(await within(sheet).findByRole('button', { name: 'Exportar ZIP' }))

    expect(await within(sheet).findByText('Integridade violada')).toBeInTheDocument()
    expect(within(sheet).getByRole('button', { name: 'Exportar ZIP' })).toBeDisabled()
    expect(within(sheet).queryByText(/tente/i)).not.toBeInTheDocument()
    expect(saveBlob).not.toHaveBeenCalled()
  })

  it('papel Consulta exporta, mas não cria registro', async () => {
    await api.put('/organizations/active', { organizationId: MOCK_INSTITUTION_ID })
    renderRoutes(routes, '/registros')

    expect(
      await screen.findByText('A organização ativa ainda não tem registros'),
    ).toBeInTheDocument()
    expect(screen.queryByRole('link', { name: /registro/i })).not.toBeInTheDocument()
  })
})
