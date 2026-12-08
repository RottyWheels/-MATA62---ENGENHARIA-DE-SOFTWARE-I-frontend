import { screen, waitFor, within } from '@testing-library/react'
import { toast } from 'sonner'
import { describe, expect, it, vi } from 'vitest'

import { getBalanceQueryKey } from '@/features/credits'
import { setMockContractMode } from '@/mocks/handlers/credits'
import { TAB_SYNC_CHANNEL } from '@/features/organizations'
import {
  MOCK_DEMO_PERSONAL_ID,
  MOCK_INSTITUTION_ID,
  MOCK_OFFICE_ID,
  setMockMembership,
} from '@/mocks/handlers/organizations'
import { server } from '@/mocks/server'
import { getDisplayedOrganizationId } from '@/shared/api/active-organization'
import { http } from '@/shared/api/http'
import { renderRoutes } from '@/test/render'
import { loginAsDemo } from '@/test/session'

import { AppLayout } from './AppLayout'

const routes = [
  {
    element: <AppLayout />,
    children: [
      { path: '/perfil', element: <p>perfil</p> },
      { path: '/registros/:id?', element: <p>registros</p> },
    ],
  },
]

const balance = () => screen.getAllByTestId('saldo-creditos')[0]!
const switcher = () => screen.findByRole('button', { name: /^Organização ativa/ })
const navLink = (name: string) => screen.queryByRole('link', { name })

async function open(path = '/perfil') {
  await loginAsDemo()
  const view = renderRoutes(routes, path)
  await waitFor(() => expect(balance()).toHaveTextContent('Créditos: 10'))
  return view
}

async function choose(user: Awaited<ReturnType<typeof open>>['user'], name: RegExp) {
  await user.click(await switcher())
  await user.click(await screen.findByRole('menuitemradio', { name }))
}

/** Como se outra aba tivesse trocado a organização da sessão. */
const switchElsewhere = (organizationId: string) =>
  http.put('/organizations/active', { organizationId })

/** Cabeçalho `X-Organizacao-Id` das consultas de saldo. */
function spyBalanceHeader() {
  const headers: (string | null)[] = []
  server.events.on('request:start', ({ request }) => {
    if (request.url.endsWith('/api/credits/balance')) {
      headers.push(request.headers.get('X-Organizacao-Id'))
    }
  })
  return headers
}

describe('AppLayout: organização ativa', () => {
  it('mostra a organização, o tipo e o papel', async () => {
    await open()

    const trigger = await switcher()
    expect(trigger).toHaveTextContent('Pessoal')
    expect(trigger).toHaveTextContent('Pessoal · Administrador')
    expect(navLink('Novo Registro')).toBeInTheDocument()
    expect(navLink('Comprar Créditos')).toBeInTheDocument()
  })

  it('por contrato, o item de créditos vira "Créditos" e aparece para quem consulta', async () => {
    setMockContractMode(true)
    await loginAsDemo()
    await http.put('/organizations/active', { organizationId: MOCK_OFFICE_ID })
    renderRoutes(routes, '/perfil')

    expect(await screen.findByRole('link', { name: 'Créditos' })).toHaveAttribute(
      'href',
      '/creditos',
    )
    expect(navLink('Comprar Créditos')).not.toBeInTheDocument()
  })

  it('ao trocar, descarta o cache e consulta tudo na nova organização', async () => {
    const headers = spyBalanceHeader()
    const { user, queryClient, router } = await open('/registros/abc')
    queryClient.setQueryData(['records', 'detail', 'antigo'], { id: 'antigo' })

    await choose(user, /Escritório Exemplo/)

    await waitFor(() => expect(balance()).toHaveTextContent('Créditos: 25'))
    expect(queryClient.getQueryData(['records', 'detail', 'antigo'])).toBeUndefined()
    expect(queryClient.getQueryData(getBalanceQueryKey())).toEqual({ balance: 25 })
    expect(headers.at(-1)).toBe(MOCK_OFFICE_ID)
    // O registro aberto era da organização anterior.
    expect(router.state.location.pathname).toBe('/registros')
    expect(navLink('Novo Registro')).toBeInTheDocument()
    expect(navLink('Comprar Créditos')).not.toBeInTheDocument()
  })

  it('papel Consulta não vê nem criar registro nem comprar', async () => {
    const { user } = await open()

    await choose(user, /Instituição Exemplo/)

    await waitFor(() => expect(navLink('Novo Registro')).not.toBeInTheDocument())
    expect(navLink('Comprar Créditos')).not.toBeInTheDocument()
    expect(navLink('Lista dos Registros')).toBeInTheDocument()
  })

  it('404 na troca: avisa e recarrega a lista', async () => {
    const error = vi.spyOn(toast, 'error')
    const { user } = await open()
    await user.click(await switcher())
    const office = await screen.findByRole('menuitemradio', { name: /Escritório Exemplo/ })
    setMockMembership(MOCK_OFFICE_ID, null)

    await user.click(office)

    await waitFor(() =>
      expect(error).toHaveBeenCalledWith('Organização não encontrada', expect.anything()),
    )
    await user.click(await switcher())
    const menu = await screen.findByRole('menu')
    await waitFor(() => expect(within(menu).getAllByRole('menuitemradio')).toHaveLength(3))
    expect(getDisplayedOrganizationId()).toBe(MOCK_DEMO_PERSONAL_ID)
  })

  it('403 PERMISSAO_NEGADA: avisa, atualiza o papel e não desloga', async () => {
    const error = vi.spyOn(toast, 'error')
    const { router } = await open()
    setMockMembership(MOCK_DEMO_PERSONAL_ID, 'CONSULTA')

    await expect(http.post('/credits/purchases', {})).rejects.toThrow()

    expect(error).toHaveBeenCalledWith('Sem permissão', expect.anything())
    await waitFor(() => expect(navLink('Comprar Créditos')).not.toBeInTheDocument())
    expect(router.state.location.pathname).toBe('/perfil')
  })

  it('ORGANIZACAO_ATIVA_ALTERADA: recarrega a organização e avisa', async () => {
    const warning = vi.spyOn(toast, 'warning')
    await open()
    await switchElsewhere(MOCK_OFFICE_ID)

    await expect(http.get('/credits/balance')).rejects.toMatchObject({
      response: { data: { code: 'ORGANIZACAO_ATIVA_ALTERADA' } },
    })

    await waitFor(() => expect(balance()).toHaveTextContent('Créditos: 25'))
    expect(warning).toHaveBeenCalledWith('A organização ativa mudou', expect.anything())
  })

  it('avisa as outras abas ao trocar', async () => {
    const { user } = await open()
    const otherTab = new BroadcastChannel(TAB_SYNC_CHANNEL)
    const received = new Promise((resolve) => (otherTab.onmessage = (e) => resolve(e.data)))

    await choose(user, /Escritório Exemplo/)

    expect(await received).toEqual({ organizationId: MOCK_OFFICE_ID })
    otherTab.close()
  })

  it('recarrega quando outra aba troca (BroadcastChannel)', async () => {
    await open()
    await switchElsewhere(MOCK_INSTITUTION_ID)
    const otherTab = new BroadcastChannel(TAB_SYNC_CHANNEL)

    otherTab.postMessage({ organizationId: MOCK_INSTITUTION_ID })

    await waitFor(() => expect(balance()).toHaveTextContent('Créditos: 0'))
    expect(await switcher()).toHaveTextContent('Instituição Exemplo')
    otherTab.close()
  })

  it('sem BroadcastChannel, usa o evento storage', async () => {
    vi.stubGlobal('BroadcastChannel', undefined)
    await open()
    await switchElsewhere(MOCK_OFFICE_ID)

    window.dispatchEvent(
      new StorageEvent('storage', { key: TAB_SYNC_CHANNEL, newValue: '{"at":1}' }),
    )

    await waitFor(() => expect(balance()).toHaveTextContent('Créditos: 25'))
    vi.unstubAllGlobals()
  })
})
