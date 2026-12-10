import { screen } from '@testing-library/react'
import { http, HttpResponse } from 'msw'
import { describe, expect, it } from 'vitest'

import { server } from '@/mocks/server'
import { renderRoutes } from '@/test/render'

import { PasswordResetPage } from './PasswordResetPage'

const routes = [{ path: '/recuperar-senha', element: <PasswordResetPage /> }]

describe('PasswordResetPage', () => {
  it('mostra a mesma confirmação neutra ao enviar (não revela se o e-mail existe)', async () => {
    const { user } = renderRoutes(routes, '/recuperar-senha')

    await user.type(await screen.findByLabelText('E-mail'), 'alguem@veridt.test')
    await user.click(screen.getByRole('button', { name: 'Enviar instruções' }))

    expect(await screen.findByText('Verifique seu e-mail')).toBeInTheDocument()
  })

  it('mostra o aviso de limite de tentativas no 429, com o tempo de espera', async () => {
    server.use(
      http.post(
        '*/api/auth/password-reset',
        () =>
          new HttpResponse(
            JSON.stringify({
              status: 429,
              code: 'MUITAS_TENTATIVAS',
              message: 'Muitas tentativas.',
            }),
            { status: 429, headers: { 'Retry-After': '300', 'Content-Type': 'application/json' } },
          ),
      ),
    )
    const { user } = renderRoutes(routes, '/recuperar-senha')

    await user.type(await screen.findByLabelText('E-mail'), 'alguem@veridt.test')
    await user.click(screen.getByRole('button', { name: 'Enviar instruções' }))

    expect(
      await screen.findByText('Muitas tentativas. Tente de novo em cerca de 5 minutos.'),
    ).toBeInTheDocument()
    // Não mostra a confirmação de sucesso quando foi bloqueado.
    expect(screen.queryByText('Verifique seu e-mail')).not.toBeInTheDocument()
  })
})
