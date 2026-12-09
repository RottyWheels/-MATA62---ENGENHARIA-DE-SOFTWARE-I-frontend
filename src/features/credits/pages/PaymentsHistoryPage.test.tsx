import { screen, waitFor, within } from '@testing-library/react'
import { http, HttpResponse } from 'msw'
import { afterEach, describe, expect, it } from 'vitest'

import { server } from '@/mocks/server'
import { renderRoutes } from '@/test/render'
import { loginAsDemo, loginAsNewUser } from '@/test/session'

import { PaymentsHistoryPage } from './PaymentsHistoryPage'

const routes = [
  { path: '/creditos', element: <p>compra de créditos</p> },
  { path: '/creditos/historico', element: <PaymentsHistoryPage /> },
]

afterEach(() => {
  server.resetHandlers()
})

describe('PaymentsHistoryPage', () => {
  it('lista as compras da organização ativa, da mais recente para a mais antiga', async () => {
    await loginAsDemo()
    renderRoutes(routes, '/creditos/historico')

    const rows = await screen.findAllByRole('row')
    // 1 linha de cabeçalho + 4 compras semeadas para o demo.
    expect(rows).toHaveLength(5)

    const first = within(rows[1]!)
    expect(first.getByText('Premium')).toBeInTheDocument()
    expect(first.getByText('Mercado Pago')).toBeInTheDocument()
    expect(first.getByText('Pagamento aprovado')).toBeInTheDocument()

    expect(screen.getByText('Pagamento recusado')).toBeInTheDocument()
    expect(screen.getByText('Pagamento expirado')).toBeInTheDocument()
  })

  it('mostra o estado vazio para quem ainda não comprou', async () => {
    await loginAsNewUser('historico.vazio@veridt.test')
    renderRoutes(routes, '/creditos/historico')

    expect(await screen.findByText('A organização ativa ainda não tem compras')).toBeInTheDocument()
    // Há dois "Comprar créditos" (ação do cabeçalho e botão do estado vazio); ambos levam à compra.
    const links = screen.getAllByRole('link', { name: 'Comprar créditos' })
    expect(links).toHaveLength(2)
    for (const link of links) expect(link).toHaveAttribute('href', '/creditos')
  })

  it('mostra o erro e deixa tentar de novo', async () => {
    await loginAsDemo()
    server.use(http.get('*/api/credits/payments', () => new HttpResponse(null, { status: 500 })))
    const { user } = renderRoutes(routes, '/creditos/historico')

    // A consulta tenta de novo em erros 5xx (com backoff), então o erro demora a aparecer.
    expect(
      await screen.findByText('Não foi possível carregar o histórico', undefined, {
        timeout: 8000,
      }),
    ).toBeInTheDocument()

    // Restaura o handler real e tenta de novo: a lista carrega.
    server.resetHandlers()
    await user.click(screen.getByRole('button', { name: 'Tentar novamente' }))

    await waitFor(() => expect(screen.getByRole('table')).toBeInTheDocument())
  })
})
