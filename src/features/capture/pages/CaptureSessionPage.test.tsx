import { screen, waitFor } from '@testing-library/react'
import { describe, expect, it } from 'vitest'

import type { CaptureType } from '@/features/capture'
import {
  failMockCapture,
  mockCaptureId,
  openMockSite,
  saveMockPart,
  setMockAutoRun,
} from '@/mocks/handlers/capture'
import { http } from '@/shared/api/http'
import { renderRoutes } from '@/test/render'
import { loginAsDemo, sessionBalance } from '@/test/session'

import { CaptureSessionPage } from './CaptureSessionPage'
import { NewCapturePage } from './NewCapturePage'

const routes = [
  { path: '/capturas/nova', element: <NewCapturePage /> },
  { path: '/capturas/:id/sessao', element: <CaptureSessionPage /> },
  { path: '/registros/:id?', element: <p>tela de registros</p> },
]

async function startCapture(
  type: CaptureType,
  url = 'https://imobiliaria-exemplo.com.br/anuncio/4821',
) {
  setMockAutoRun(false)
  await loginAsDemo()
  const { data } = await http.post<{ id: string; recordId: string }>(
    '/captures',
    { type, title: 'Anúncio do imóvel', url },
    { headers: { 'Idempotency-Key': crypto.randomUUID() } },
  )
  return data
}

const announcement = () => screen.getByRole('status').textContent

describe('CaptureSessionPage: tela', () => {
  it('aguarda a imagem e abre o registro', async () => {
    const { id, recordId } = await startCapture('TELA')
    const { router } = renderRoutes(routes, `/capturas/${id}/sessao`)

    expect(await screen.findByText('Abrindo a página no navegador seguro…')).toBeInTheDocument()
    // Sem o título no estado da navegação, ele vem do registro.
    await waitFor(() =>
      expect(screen.getByLabelText('Título do Registro')).toHaveValue('Anúncio do imóvel'),
    )
    expect(screen.getByLabelText('Tipo')).toHaveValue('Tela')

    openMockSite(id)
    saveMockPart(id)

    await waitFor(() => expect(router.state.location.pathname).toBe(`/registros/${recordId}`))
    expect(router.state.historyAction).toBe('REPLACE')
  })

  it('página que não abre: explica o estorno e volta ao formulário preenchido', async () => {
    const { id } = await startCapture('TELA', 'https://nao-abre.exemplo.com.br/produto')
    const before = await sessionBalance()
    const { user, router } = renderRoutes(routes, `/capturas/${id}/sessao`)
    await screen.findByText('Abrindo a página no navegador seguro…')

    openMockSite(id)

    expect(
      await screen.findByRole('heading', { name: 'Não foi possível abrir a página' }),
    ).toBeInTheDocument()
    expect(screen.getByText(/O crédito foi estornado/)).toBeInTheDocument()
    expect(screen.queryByRole('link', { name: 'Ver registro' })).not.toBeInTheDocument()
    expect(await sessionBalance()).toBe(before + 1)

    await user.click(screen.getByRole('button', { name: 'Tentar de novo' }))

    await waitFor(() => expect(router.state.location.pathname).toBe('/capturas/nova'))
    expect(await screen.findByLabelText('Título do Registro')).toHaveValue('Anúncio do imóvel')
    expect(screen.getByLabelText('URL do site')).toHaveValue(
      'https://nao-abre.exemplo.com.br/produto',
    )
  })

  it('captura inexistente', async () => {
    await loginAsDemo()
    renderRoutes(routes, `/capturas/${mockCaptureId(99)}/sessao`)

    expect(await screen.findByText('Captura não encontrada')).toBeInTheDocument()
    expect(screen.getByRole('link', { name: 'Novo Registro' })).toHaveAttribute(
      'href',
      '/capturas/nova',
    )
  })
})

describe('CaptureSessionPage: vídeo', () => {
  async function openRecording() {
    const capture = await startCapture('VIDEO')
    const rendered = renderRoutes(routes, `/capturas/${capture.id}/sessao`)
    await screen.findByText('Abrindo a página no navegador seguro…')
    expect(screen.getByRole('button', { name: 'Parar gravação' })).toBeDisabled()
    openMockSite(capture.id)
    await waitFor(() => expect(announcement()).toBe('Gravando a navegação.'), { timeout: 5_000 })
    return { ...capture, ...rendered }
  }

  it('mostra a página ao vivo, as partes salvas e os créditos gastos', async () => {
    const { id } = await openRecording()

    await waitFor(() =>
      expect(screen.queryByText('Abrindo a página no navegador seguro…')).not.toBeInTheDocument(),
    )
    expect(screen.getByLabelText(/Navegador remoto/)).toHaveAttribute('tabindex', '0')
    expect(screen.getByText('Gravando')).toBeInTheDocument()
    expect(screen.getByText('Créditos gastos:').nextSibling).toHaveTextContent('2 créditos')
    expect(screen.getByRole('button', { name: 'Voltar à página anterior' })).toBeEnabled()

    saveMockPart(id)
    await waitFor(
      () => expect(screen.getByText('Partes salvas:').nextSibling).toHaveTextContent('1'),
      { timeout: 8_000 },
    )
  })

  it('"Parar gravação" conclui e mostra o resumo com o link do registro', async () => {
    const { id, recordId, user } = await openRecording()
    saveMockPart(id)

    await user.click(screen.getByRole('button', { name: 'Parar gravação' }))

    expect(
      await screen.findByRole('heading', { name: 'Gravação concluída' }, { timeout: 5_000 }),
    ).toBeInTheDocument()
    expect(screen.getByText(/Você parou a gravação/)).toBeInTheDocument()
    expect(screen.getByText('Partes salvas').nextSibling).toHaveTextContent('2')
    expect(screen.getByRole('link', { name: 'Ver registro' })).toHaveAttribute(
      'href',
      `/registros/${recordId}`,
    )
  })

  it('queda no meio: avisa que as partes salvas ficaram no registro', async () => {
    const { id } = await openRecording()
    saveMockPart(id)

    failMockCapture(id)

    expect(
      await screen.findByRole('heading', { name: 'O navegador seguro falhou' }, { timeout: 5_000 }),
    ).toBeInTheDocument()
    expect(screen.getByText(/As partes já salvas continuam no registro/)).toBeInTheDocument()
    expect(screen.getByRole('link', { name: 'Ver registro' })).toBeInTheDocument()
  })
})
