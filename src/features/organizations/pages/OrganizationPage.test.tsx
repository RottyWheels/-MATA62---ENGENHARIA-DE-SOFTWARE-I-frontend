import { screen, waitFor, within } from '@testing-library/react'
import { http as mswHttp } from 'msw'
import { toast } from 'sonner'
import { describe, expect, it, vi } from 'vitest'

import { RequirePermission } from '@/features/organizations'
import {
  breakMockAuditChain,
  MOCK_ADMIN_OFFICE_ID,
  MOCK_OFFICE_ID,
} from '@/mocks/handlers/organizations'
import { server } from '@/mocks/server'
import { problem } from '@/mocks/utils'
import { http } from '@/shared/api/http'
import { saveBlob } from '@/shared/lib/download'
import { renderRoutes } from '@/test/render'
import { loginAsDemo } from '@/test/session'

import { OrganizationPage } from './OrganizationPage'

vi.mock(import('@/shared/lib/download'), async (importOriginal) => ({
  ...(await importOriginal()),
  saveBlob: vi.fn(),
}))

const routes = [
  {
    element: <RequirePermission permission="GERIR_ORGANIZACAO" />,
    children: [{ path: '/organizacao', element: <OrganizationPage /> }],
  },
  { path: '/registros', element: <p>registros</p> },
  { path: '/login', element: <p>tela de login</p> },
]

/** Abre a tela numa organização do demo (por padrão, o escritório que ele administra). */
async function open(organizationId: string | null = MOCK_ADMIN_OFFICE_ID) {
  await loginAsDemo()
  if (organizationId) await http.put('/organizations/active', { organizationId })
  return renderRoutes(routes, '/organizacao')
}

/** `X-Organizacao-Id` das escritas em membros e convites. */
function spyWriteHeaders() {
  const headers: (string | null)[] = []
  server.events.on('request:start', ({ request }) => {
    if (request.method !== 'GET' && request.url.includes('/api/organizations/active/')) {
      headers.push(request.headers.get('X-Organizacao-Id'))
    }
  })
  return headers
}

const membersList = () => screen.findByRole('list', { name: 'Membros' })
const invitationsList = () => screen.findByRole('list', { name: 'Convites pendentes' })

describe('OrganizationPage', () => {
  it('lista membros e convites, com o vencido marcado', async () => {
    await open()

    expect(await screen.findByRole('heading', { name: 'Moraes & Lima' })).toBeInTheDocument()
    const members = await membersList()
    expect(within(members).getAllByRole('listitem')).toHaveLength(4)
    expect((await within(members).findByText('(você)')).parentElement).toHaveTextContent(
      'Usuária Demo (você)',
    )
    expect(
      within(members).getByRole('combobox', { name: 'Papel de Bruno Santos' }),
    ).toHaveTextContent('Registrador')

    const invitations = await invitationsList()
    expect(within(invitations).getByText('diego.alves@veridt.test')).toBeInTheDocument()
    expect(within(invitations).getByText(/Vencido em/)).toBeInTheDocument()
  })

  it('convida com o papel escolhido e manda o cabeçalho da organização', async () => {
    const headers = spyWriteHeaders()
    const { user } = await open()
    await invitationsList()

    await user.click(screen.getByRole('button', { name: 'Convidar' }))
    const dialog = await screen.findByRole('dialog', { name: 'Convidar membro' })
    await user.type(within(dialog).getByLabelText('E-mail'), 'Nova.Pessoa@veridt.test')
    await user.click(within(dialog).getByRole('combobox', { name: 'Papel' }))
    await user.click(await screen.findByRole('option', { name: 'Consulta' }))
    await user.click(within(dialog).getByRole('button', { name: 'Enviar convite' }))

    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument())
    const invitations = await invitationsList()
    expect(await within(invitations).findByText('nova.pessoa@veridt.test')).toBeInTheDocument()
    expect(headers).toEqual([MOCK_ADMIN_OFFICE_ID])
  })

  it('JA_E_MEMBRO aparece no campo de e-mail', async () => {
    const { user } = await open()
    await invitationsList()

    await user.click(screen.getByRole('button', { name: 'Convidar' }))
    const dialog = await screen.findByRole('dialog', { name: 'Convidar membro' })
    await user.type(within(dialog).getByLabelText('E-mail'), 'bruno.santos@veridt.test')
    await user.click(within(dialog).getByRole('button', { name: 'Enviar convite' }))

    expect(await within(dialog).findByText(/já é membro/)).toBeInTheDocument()
    expect(within(dialog).getByLabelText('E-mail')).toHaveAttribute('aria-invalid', 'true')
  })

  it('muda o papel depois de confirmar que as sessões serão encerradas', async () => {
    const headers = spyWriteHeaders()
    const { user } = await open()
    const members = await membersList()

    await user.click(within(members).getByRole('combobox', { name: 'Papel de Bruno Santos' }))
    await user.click(await screen.findByRole('option', { name: 'Consulta' }))
    const dialog = await screen.findByRole('dialog', { name: 'Mudar o papel?' })
    expect(dialog).toHaveTextContent('As sessões de Bruno Santos serão encerradas')
    await user.click(within(dialog).getByRole('button', { name: 'Mudar papel' }))

    await waitFor(() =>
      expect(
        within(members).getByRole('combobox', { name: 'Papel de Bruno Santos' }),
      ).toHaveTextContent('Consulta'),
    )
    expect(headers).toEqual([MOCK_ADMIN_OFFICE_ID])
  })

  it('mudar o próprio papel encerra a sessão e leva ao login', async () => {
    const info = vi.spyOn(toast, 'info')
    const { user } = await open()
    const members = await membersList()

    await user.click(within(members).getByRole('combobox', { name: 'Papel de Usuária Demo' }))
    await user.click(await screen.findByRole('option', { name: 'Consulta' }))
    const dialog = await screen.findByRole('dialog', { name: 'Mudar o papel?' })
    expect(dialog).toHaveTextContent('Sua sessão será encerrada')
    await user.click(within(dialog).getByRole('button', { name: 'Mudar papel' }))

    expect(await screen.findByText('tela de login')).toBeInTheDocument()
    expect(info).toHaveBeenCalledWith('Sua sessão foi encerrada', {
      description: expect.stringContaining('Consulta'),
    })
  })

  it('ULTIMO_ADMINISTRADOR explica que falta outro administrador', async () => {
    const error = vi.spyOn(toast, 'error')
    server.use(
      mswHttp.delete('*/api/organizations/active/members/:userId', () =>
        problem(409, 'ULTIMO_ADMINISTRADOR', 'Último administrador.'),
      ),
    )
    const { user } = await open()
    const members = await membersList()

    await user.click(within(members).getByRole('button', { name: 'Remover Carla Lima' }))
    const dialog = await screen.findByRole('dialog', { name: 'Remover membro?' })
    await user.click(within(dialog).getByRole('button', { name: 'Remover' }))

    await waitFor(() =>
      expect(error).toHaveBeenCalledWith('Não foi possível remover', {
        description: expect.stringContaining('pelo menos um administrador'),
      }),
    )
    expect(within(members).getByText('Carla Lima')).toBeInTheDocument()
  })

  it('remove um membro', async () => {
    const { user } = await open()
    const members = await membersList()

    await user.click(within(members).getByRole('button', { name: 'Remover Ana Souza' }))
    await user.click(
      within(await screen.findByRole('dialog', { name: 'Remover membro?' })).getByRole('button', {
        name: 'Remover',
      }),
    )

    await waitFor(() => expect(within(members).queryByText('Ana Souza')).not.toBeInTheDocument())
  })

  it('reenvia o vencido e revoga um convite', async () => {
    const { user } = await open()
    const invitations = await invitationsList()

    await user.click(
      within(invitations).getByRole('button', {
        name: 'Reenviar convite para paula.reis@veridt.test',
      }),
    )
    await waitFor(() =>
      expect(within(invitations).queryByText(/Vencido em/)).not.toBeInTheDocument(),
    )

    await user.click(
      within(invitations).getByRole('button', {
        name: 'Revogar convite para diego.alves@veridt.test',
      }),
    )
    await user.click(
      within(await screen.findByRole('dialog', { name: 'Revogar convite?' })).getByRole('button', {
        name: 'Revogar',
      }),
    )
    await waitFor(() =>
      expect(within(invitations).queryByText('diego.alves@veridt.test')).not.toBeInTheDocument(),
    )
  })

  it('na pessoal, oferece criar um escritório e passa a mostrá-lo', async () => {
    const { user, router } = await open(null)

    expect(await screen.findByText('A organização pessoal é só sua')).toBeInTheDocument()
    await user.click(screen.getByRole('button', { name: 'Criar escritório' }))
    const dialog = await screen.findByRole('dialog', { name: 'Criar escritório' })
    await user.type(within(dialog).getByLabelText('Nome do escritório'), 'Novo Escritório')
    await user.click(within(dialog).getByRole('button', { name: 'Criar escritório' }))

    expect(await screen.findByRole('heading', { name: 'Novo Escritório' })).toBeInTheDocument()
    expect(screen.getByText('Escritório · Administrador')).toBeInTheDocument()
    expect(router.state.location.pathname).toBe('/organizacao')
    expect(within(await membersList()).getAllByRole('listitem')).toHaveLength(1)
  })

  it('CRIACAO_DE_ORGANIZACAO_INDISPONIVEL avisa no formulário', async () => {
    server.use(
      mswHttp.post('*/api/organizations', () =>
        problem(422, 'CRIACAO_DE_ORGANIZACAO_INDISPONIVEL', 'Indisponível.'),
      ),
    )
    const { user } = await open(null)

    await user.click(await screen.findByRole('button', { name: 'Criar escritório' }))
    const dialog = await screen.findByRole('dialog', { name: 'Criar escritório' })
    await user.type(within(dialog).getByLabelText('Nome do escritório'), 'Outro')
    await user.click(within(dialog).getByRole('button', { name: 'Criar escritório' }))

    expect(
      await within(dialog).findByText('Nesta instalação não é possível criar escritórios.'),
    ).toBeInTheDocument()
  })

  it('quem não é administrador não vê a tela', async () => {
    await open(MOCK_OFFICE_ID)
    expect(await screen.findByText('Sem permissão')).toBeInTheDocument()
  })

  it('verifica a auditoria: íntegra', async () => {
    const { user } = await open()
    await user.click(await screen.findByRole('button', { name: 'Verificar integridade' }))
    expect(await screen.findByText('Cadeia íntegra')).toBeInTheDocument()
  })

  it('verifica a auditoria: mostra o primeiro elo quebrado', async () => {
    breakMockAuditChain(MOCK_ADMIN_OFFICE_ID, 42, 'HASH_DIVERGENTE')
    const { user } = await open()
    await user.click(await screen.findByRole('button', { name: 'Verificar integridade' }))
    expect(await screen.findByText('Cadeia quebrada')).toBeInTheDocument()
    expect(screen.getByText(/evento 42: o conteúdo do evento não confere/)).toBeInTheDocument()
  })

  it('motivo vazio da quebra vira "motivo não informado"', async () => {
    breakMockAuditChain(MOCK_ADMIN_OFFICE_ID, 7, '')
    const { user } = await open()
    await user.click(await screen.findByRole('button', { name: 'Verificar integridade' }))
    expect(await screen.findByText(/evento 7: motivo não informado/)).toBeInTheDocument()
  })

  it('exporta a auditoria em NDJSON com o nome do backend', async () => {
    const { user } = await open()
    await user.click(await screen.findByRole('button', { name: 'Exportar (NDJSON)' }))
    await waitFor(() => expect(saveBlob).toHaveBeenCalled())
    const [blob, filename] = vi.mocked(saveBlob).mock.calls[0]!
    expect(filename).toBe(`auditoria-${MOCK_ADMIN_OFFICE_ID}.ndjson`)
    const lines = (await blob.text()).split('\n')
    expect(lines).toHaveLength(3)
    expect(JSON.parse(lines[0]!)).toMatchObject({ seq: 1, organizacaoId: MOCK_ADMIN_OFFICE_ID })
  })

  it('a organização pessoal também tem auditoria', async () => {
    await open(null)
    expect(await screen.findByRole('button', { name: 'Verificar integridade' })).toBeInTheDocument()
  })
})
