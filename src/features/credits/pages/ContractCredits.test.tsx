import { screen, waitFor, within } from '@testing-library/react'
import { http, HttpResponse } from 'msw'
import { toast } from 'sonner'
import { afterEach, describe, expect, it, vi } from 'vitest'

import { setMockContractMode } from '@/mocks/handlers/credits'
import { MOCK_OFFICE_ID } from '@/mocks/handlers/organizations'
import { server } from '@/mocks/server'
import { http as api } from '@/shared/api/http'
import { renderRoutes } from '@/test/render'
import { loginAsDemo, sessionBalance } from '@/test/session'

import { PurchasePage } from './PurchasePage'

const routes = [{ path: '/creditos', element: <PurchasePage /> }]

/** `Idempotency-Key` de cada `POST /api/credits/grants`. */
function spyGrantKeys() {
  const keys: (string | null)[] = []
  server.events.on('request:start', ({ request }) => {
    if (request.method === 'POST' && request.url.endsWith('/api/credits/grants')) {
      keys.push(request.headers.get('Idempotency-Key'))
    }
  })
  return keys
}

describe('Créditos por contrato', () => {
  afterEach(() => server.events.removeAllListeners())

  it('o administrador concede créditos, com Idempotency-Key, e o saldo sobe', async () => {
    setMockContractMode(true)
    const keys = spyGrantKeys()
    await loginAsDemo()
    const { user } = renderRoutes(routes, '/creditos')

    expect(await screen.findByRole('heading', { name: 'Créditos' })).toBeInTheDocument()
    expect(screen.queryByText('Escolha um pacote')).not.toBeInTheDocument()
    expect(await screen.findByText('Nenhuma concessão ainda.')).toBeInTheDocument()

    await user.type(screen.getByLabelText('Quantidade'), '100')
    await user.type(screen.getByLabelText('Justificativa'), 'Cota do trimestre')
    await user.click(screen.getByRole('button', { name: 'Conceder créditos' }))

    const list = await screen.findByRole('list', { name: 'Concessões' })
    expect(within(list).getByText('+100 créditos')).toBeInTheDocument()
    expect(within(list).getByText('Cota do trimestre')).toBeInTheDocument()
    expect(within(list).getByText(/concedida por você/)).toBeInTheDocument()
    expect(
      await screen.findByText('Saldo de créditos da organização ativa: 110'),
    ).toBeInTheDocument()
    expect(keys).toHaveLength(1)
    expect(keys[0]).toMatch(/^[0-9a-f-]{36}$/)
    expect(await sessionBalance()).toBe(110)
  })

  it('valida a quantidade e a justificativa antes de enviar', async () => {
    setMockContractMode(true)
    await loginAsDemo()
    const { user } = renderRoutes(routes, '/creditos')

    await user.type(await screen.findByLabelText('Quantidade'), '0')
    await user.click(screen.getByRole('button', { name: 'Conceder créditos' }))

    expect(await screen.findByText(/De 1 a 1.000.000 créditos/)).toBeInTheDocument()
    expect(screen.getByText('Informe a justificativa.')).toBeInTheDocument()
  })

  it('quem não é administrador vê o saldo e as concessões, sem o formulário', async () => {
    setMockContractMode(true)
    await loginAsDemo()
    await api.put('/organizations/active', { organizationId: MOCK_OFFICE_ID })
    renderRoutes(routes, '/creditos')

    expect(await screen.findByText(/concede pelo contrato/)).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'Conceder créditos' })).not.toBeInTheDocument()
    expect(await screen.findByText('Nenhuma concessão ainda.')).toBeInTheDocument()
  })

  it('COMPRA_INDISPONIVEL na compra troca para a tela do contrato', async () => {
    await loginAsDemo()
    const { user } = renderRoutes(routes, '/creditos')
    await user.click(await screen.findByRole('button', { name: 'Escolher: Básico' }))
    await user.type(screen.getByLabelText('CPF'), '52998224725')
    await user.type(screen.getByLabelText('Telefone'), '71998765432')
    await user.type(screen.getByLabelText('CEP'), '40170115')
    await user.type(screen.getByLabelText('Endereço'), 'Av. Adhemar de Barros')
    await user.type(screen.getByLabelText('Número'), '500')
    await user.type(screen.getByLabelText('Bairro'), 'Ondina')
    await user.type(screen.getByLabelText('Cidade'), 'Salvador')
    await user.click(screen.getByRole('combobox', { name: 'Estado' }))
    await user.click(
      within(screen.getByRole('listbox')).getByRole('option', { name: 'Bahia (BA)' }),
    )

    setMockContractMode(true)
    await user.click(screen.getByRole('button', { name: 'Pagar com PIX' }))

    expect(await screen.findByRole('button', { name: 'Conceder créditos' })).toBeInTheDocument()
  }, 15_000)

  it('sem pacotes à venda, avisa em vez de mostrar uma lista vazia', async () => {
    server.use(http.get('*/api/credits/packages', () => HttpResponse.json([])))
    await loginAsDemo()
    renderRoutes(routes, '/creditos')

    expect(await screen.findByText('Nenhum pacote à venda no momento.')).toBeInTheDocument()
  })

  it('fora do contrato, GET /api/credits/grants responde 404 e a tela é a de compra', async () => {
    await loginAsDemo()
    renderRoutes(routes, '/creditos')

    expect(await screen.findByRole('heading', { name: 'Compra de Créditos' })).toBeInTheDocument()
    await waitFor(() => expect(screen.queryByText('Concessões')).not.toBeInTheDocument())
  })
  it('falha do servidor ao sondar o modo não vira compra nem dispara toast', async () => {
    const error = vi.spyOn(toast, 'error')
    let fail = true
    server.use(
      http.get('*/api/credits/grants', () =>
        fail ? new HttpResponse(null, { status: 503 }) : HttpResponse.json([]),
      ),
    )
    await loginAsDemo()
    const { user } = renderRoutes(routes, '/creditos')

    expect(
      await screen.findByText('Não foi possível carregar os créditos.', {}, { timeout: 6000 }),
    ).toBeInTheDocument()
    expect(screen.queryByRole('heading', { name: 'Compra de Créditos' })).not.toBeInTheDocument()
    expect(error).not.toHaveBeenCalled()

    fail = false
    await user.click(screen.getByRole('button', { name: 'Tentar novamente' }))
    expect(await screen.findByText('Nenhuma concessão ainda.')).toBeInTheDocument()
  }, 10_000)

  it('403 na sondagem também é contrato: a rota existe', async () => {
    server.use(
      http.get('*/api/credits/grants', () =>
        HttpResponse.json({ status: 403, code: 'PERMISSAO_NEGADA' }, { status: 403 }),
      ),
    )
    await loginAsDemo()
    renderRoutes(routes, '/creditos')

    expect(await screen.findByRole('heading', { name: 'Créditos' })).toBeInTheDocument()
    expect(screen.queryByRole('heading', { name: 'Compra de Créditos' })).not.toBeInTheDocument()
  })
})
