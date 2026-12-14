import { screen, waitFor, within } from '@testing-library/react'
import { beforeEach, describe, expect, it } from 'vitest'

import { DEMO_USER, getSessionUser } from '@/mocks/handlers/auth'
import { http } from '@/shared/api/http'
import { renderRoutes } from '@/test/render'
import { loginAsDemo, loginAsNewLawyer } from '@/test/session'

import { EditProfilePage } from './EditProfilePage'

const routes = [
  { path: '/perfil/editar', element: <EditProfilePage /> },
  { path: '/perfil', element: <p>perfil</p> },
]

const section = (name: string) =>
  screen
    .getByText(name, { selector: '[data-slot="card-title"]' })
    .closest<HTMLElement>('[data-slot="card"]')

describe('EditProfilePage', () => {
  describe('usuário comum', () => {
    beforeEach(async () => {
      await loginAsDemo()
    })

    it('altera o nome, sem a parte da OAB', async () => {
      const { user } = renderRoutes(routes, '/perfil/editar')
      const name = await screen.findByRole('textbox', { name: 'Nome completo' })
      expect(name).toHaveValue('Usuária Demo')
      expect(screen.queryByText('Inscrições na OAB')).not.toBeInTheDocument()

      const save = screen.getByRole('button', { name: 'Salvar nome' })
      // Sem alteração, não há o que salvar.
      expect(save).toBeDisabled()

      await user.clear(name)
      await user.type(name, '  Maria   Demo  Silva ')
      await user.click(save)

      await waitFor(() => expect(getSessionUser()?.fullName).toBe('Maria Demo Silva'))
      await waitFor(() => expect(name).toHaveValue('Maria Demo Silva'))
      expect(save).toBeDisabled()
    })

    it('pede nome e sobrenome', async () => {
      const { user } = renderRoutes(routes, '/perfil/editar')
      const name = await screen.findByRole('textbox', { name: 'Nome completo' })

      await user.clear(name)
      await user.type(name, 'Maria')
      await user.click(screen.getByRole('button', { name: 'Salvar nome' }))

      expect(await screen.findByText('Informe nome e sobrenome.')).toBeInTheDocument()
      expect(getSessionUser()?.fullName).toBe('Usuária Demo')
    })

    it('senha atual errada aparece no campo', async () => {
      const { user } = renderRoutes(routes, '/perfil/editar')
      await screen.findByRole('textbox', { name: 'Nome completo' })

      await user.type(screen.getByLabelText('Senha atual'), 'senha-errada')
      await user.type(screen.getByLabelText('Nova senha'), 'Nova#Senha1')
      await user.type(screen.getByLabelText('Confirmar nova senha'), 'Nova#Senha1')
      await user.click(screen.getByRole('button', { name: 'Alterar senha' }))

      const current = screen.getByLabelText('Senha atual')
      await waitFor(() => expect(current).toHaveAttribute('aria-invalid', 'true'))
      // Só no campo: o alerta do topo não repete a mensagem.
      expect(within(section('Senha')!).getAllByText('Senha atual incorreta.')).toHaveLength(1)
    })

    it('troca a senha e limpa o formulário', async () => {
      const { user } = renderRoutes(routes, '/perfil/editar')
      await screen.findByRole('textbox', { name: 'Nome completo' })

      await user.type(screen.getByLabelText('Senha atual'), DEMO_USER.password)
      await user.type(screen.getByLabelText('Nova senha'), 'Nova#Senha1')
      await user.type(screen.getByLabelText('Confirmar nova senha'), 'Nova#Senha1')
      await user.click(screen.getByRole('button', { name: 'Alterar senha' }))

      await waitFor(() => expect(screen.getByLabelText('Senha atual')).toHaveValue(''))
      // A nova senha passa a valer no login.
      await http.post('/auth/logout')
      await expect(
        http.post('/auth/login', { email: DEMO_USER.email, password: 'Nova#Senha1' }),
      ).resolves.toBeTruthy()
    })

    it('a nova senha precisa ser diferente da atual', async () => {
      const { user } = renderRoutes(routes, '/perfil/editar')
      await screen.findByRole('textbox', { name: 'Nome completo' })

      await user.type(screen.getByLabelText('Senha atual'), 'Mesma#Senha1')
      await user.type(screen.getByLabelText('Nova senha'), 'Mesma#Senha1')
      await user.type(screen.getByLabelText('Confirmar nova senha'), 'Mesma#Senha1')
      await user.click(screen.getByRole('button', { name: 'Alterar senha' }))

      expect(
        await screen.findByText('A nova senha deve ser diferente da atual.'),
      ).toBeInTheDocument()
    })
  })

  describe('advogado', () => {
    beforeEach(async () => {
      await loginAsNewLawyer('advogada-perfil@veridt.test')
    })

    it('acrescenta uma inscrição suplementar', async () => {
      const { user } = renderRoutes(routes, '/perfil/editar')
      expect(await screen.findByRole('textbox', { name: 'Número da OAB' })).toHaveValue('12345')

      await user.click(screen.getByRole('button', { name: 'Adicionar inscrição' }))
      await user.type(screen.getByRole('textbox', { name: 'Número da OAB, inscrição 2' }), '67890')
      await user.click(screen.getByRole('combobox', { name: 'UF da inscrição 2' }))
      await user.click(await screen.findByRole('option', { name: 'SP' }))
      await user.click(screen.getByRole('button', { name: 'Salvar inscrições' }))

      await waitFor(() =>
        expect(getSessionUser()?.oabRegistrations).toEqual([
          { number: '12345', state: 'BA', type: 'PRINCIPAL' },
          { number: '67890', state: 'SP', type: 'SUPLEMENTAR' },
        ]),
      )
    })

    it('não aceita duas inscrições principais', async () => {
      const { user } = renderRoutes(routes, '/perfil/editar')
      await screen.findByRole('textbox', { name: 'Número da OAB' })

      await user.click(screen.getByRole('button', { name: 'Adicionar inscrição' }))
      await user.type(screen.getByRole('textbox', { name: 'Número da OAB, inscrição 2' }), '67890')
      await user.click(screen.getByRole('combobox', { name: 'UF da inscrição 2' }))
      await user.click(await screen.findByRole('option', { name: 'SP' }))
      await user.click(screen.getByRole('combobox', { name: 'Tipo da inscrição 2' }))
      await user.click(await screen.findByRole('option', { name: 'Principal' }))
      await user.click(screen.getByRole('button', { name: 'Salvar inscrições' }))

      expect(await screen.findByText('Só pode haver uma inscrição principal.')).toBeInTheDocument()
      expect(getSessionUser()?.oabRegistrations).toHaveLength(1)
    })
  })
})
