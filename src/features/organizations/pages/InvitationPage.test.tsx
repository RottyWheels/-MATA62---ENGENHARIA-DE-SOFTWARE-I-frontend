import { screen, waitFor } from '@testing-library/react'
import { beforeEach, describe, expect, it } from 'vitest'

import {
  MOCK_ADMIN_OFFICE_ID,
  MOCK_DEMO_INVITATION_TOKEN,
  MOCK_INVITING_OFFICE_ID,
  MOCK_NEW_USER_INVITATION_EMAIL,
  MOCK_NEW_USER_INVITATION_TOKEN,
} from '@/mocks/handlers/organizations'
import { http } from '@/shared/api/http'
import { renderRoutes } from '@/test/render'
import { loginAsDemo, loginAsNewUser } from '@/test/session'

import { InvitationPage } from './InvitationPage'

const routes = [
  { path: '/convite', element: <InvitationPage /> },
  { path: '/registros', element: <p>registros</p> },
  { path: '/login', element: <p>login</p> },
]

type Organization = { id: string; active: boolean }
const organizations = async () => (await http.get<Organization[]>('/organizations')).data

describe('InvitationPage', () => {
  beforeEach(() => sessionStorage.clear())

  it('sem token, avisa que o convite é inválido', async () => {
    renderRoutes(routes, '/convite')
    expect(await screen.findByText('Convite inválido')).toBeInTheDocument()
  })

  it('logado, aceita e passa a mostrar a organização do convite', async () => {
    await loginAsDemo()
    const { user, router } = renderRoutes(routes, `/convite?token=${MOCK_DEMO_INVITATION_TOKEN}`)

    expect(await screen.findByText('demo@veridt.test')).toBeInTheDocument()
    await user.click(screen.getByRole('button', { name: 'Aceitar convite' }))

    await waitFor(() => expect(router.state.location.pathname).toBe('/registros'))
    const list = await organizations()
    expect(list.find((o) => o.active)?.id).toBe(MOCK_INVITING_OFFICE_ID)
  })

  it('logado com outra conta, explica e oferece trocar de conta', async () => {
    await loginAsNewUser('outra@veridt.test')
    const { user, router } = renderRoutes(routes, `/convite?token=${MOCK_DEMO_INVITATION_TOKEN}`)

    await user.click(await screen.findByRole('button', { name: 'Aceitar convite' }))
    expect(await screen.findByText('O convite é de outro e-mail')).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'Aceitar convite' })).not.toBeInTheDocument()

    await user.click(screen.getByRole('button', { name: 'Entrar com outra conta' }))
    await waitFor(() => expect(router.state.location.pathname).toBe('/login'))
    expect(router.state.location.search).toBe(`?redirect=${encodeURIComponent('/convite')}`)
  })

  it('tira o token da URL e o recupera ao voltar do login', async () => {
    const first = renderRoutes(routes, `/convite?token=${MOCK_DEMO_INVITATION_TOKEN}`)
    await waitFor(() => expect(first.router.state.location.search).toBe(''))
    first.unmount()

    await loginAsDemo()
    const { user, router } = renderRoutes(routes, '/convite')
    await user.click(await screen.findByRole('button', { name: 'Aceitar convite' }))
    await waitFor(() => expect(router.state.location.pathname).toBe('/registros'))
    expect(sessionStorage.length).toBe(0)
  })

  it('token usado ou vencido mostra o convite inválido', async () => {
    await loginAsDemo()
    const { user } = renderRoutes(routes, '/convite?token=nao-existe')

    await user.click(await screen.findByRole('button', { name: 'Aceitar convite' }))
    expect(await screen.findByText('Convite inválido')).toBeInTheDocument()
  })

  it('sem sessão, o link de entrar volta para o convite', async () => {
    renderRoutes(routes, `/convite?token=${MOCK_DEMO_INVITATION_TOKEN}`)

    const link = await screen.findByRole('link', { name: 'Já tenho conta: entrar' })
    expect(link).toHaveAttribute('href', `/login?redirect=${encodeURIComponent('/convite')}`)
  })

  it('sem conta, cadastra pelo convite sem pedir o e-mail', async () => {
    const { user } = renderRoutes(routes, `/convite?token=${MOCK_NEW_USER_INVITATION_TOKEN}`)

    await user.click(await screen.findByRole('button', { name: 'Criar conta' }))
    expect(screen.queryByLabelText('E-mail')).not.toBeInTheDocument()
    await user.type(screen.getByLabelText('Nome completo'), 'Pessoa Convidada')
    await user.type(screen.getByLabelText('CPF'), '11144477735')
    await user.type(screen.getByLabelText('Senha'), 'Senha#Forte1')
    await user.type(screen.getByLabelText('Confirmar senha'), 'Senha#Forte1')
    await user.click(screen.getByRole('button', { name: 'Criar conta' }))

    expect(await screen.findByText('Você já faz parte da organização')).toBeInTheDocument()

    // A conta nasce com o e-mail do convite confirmado: o login já funciona.
    await http.post('/auth/login', {
      email: MOCK_NEW_USER_INVITATION_EMAIL,
      password: 'Senha#Forte1',
    })
    expect((await organizations()).map((o) => o.id)).toContain(MOCK_ADMIN_OFFICE_ID)
  })
})
