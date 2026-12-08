import { screen, waitFor, within } from '@testing-library/react'
import { http, HttpResponse } from 'msw'
import { describe, expect, it } from 'vitest'

import { mockCaptureId } from '@/mocks/handlers/capture'
import { server } from '@/mocks/server'
import { renderRoutes } from '@/test/render'
import { loginAsDemo, loginAsNewUser } from '@/test/session'

import { NewCapturePage } from './NewCapturePage'

const routes = [
  { path: '/capturas/nova', element: <NewCapturePage /> },
  { path: '/capturas/:id/sessao', element: <p>sessão de captura</p> },
  { path: '/creditos', element: <p>tela de créditos</p> },
]

type User = ReturnType<typeof renderRoutes>['user']

async function fill(user: User, title: string, url: string) {
  if (title) await user.type(screen.getByLabelText('Título do Registro'), title)
  if (url) await user.type(screen.getByLabelText('URL do site'), url)
}

/** Guarda o corpo e a `Idempotency-Key` de cada `POST /api/captures`. */
function recordPosts() {
  const posts: Array<{ key: string | null; body: unknown }> = []
  server.events.on('request:start', ({ request }) => {
    if (request.method === 'POST' && new URL(request.url).pathname.endsWith('/captures')) {
      const key = request.headers.get('Idempotency-Key')
      void request
        .clone()
        .json()
        .then((body) => posts.push({ key, body }))
    }
  })
  return posts
}

describe('NewCapturePage', () => {
  it('escolhe Tela ou Vídeo, com o custo de cada um', async () => {
    await loginAsDemo()
    const { user } = renderRoutes(routes, '/capturas/nova')

    const group = await screen.findByRole('radiogroup')
    expect(within(group).getByRole('radio', { name: /Tela/ })).toBeChecked()
    expect(within(group).getByText('1 crédito')).toBeInTheDocument()
    expect(within(group).getByText('2 créditos a cada 5 min')).toBeInTheDocument()
    expect(screen.getByText('A captura de tela consome 1 crédito')).toBeInTheDocument()
    expect(
      await screen.findByText(/O saldo da organização ativa é de 10 créditos/),
    ).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Capturar a tela' })).toBeEnabled()

    await user.click(within(group).getByRole('radio', { name: /Vídeo/ }))

    expect(screen.getByText('A gravação consome 2 créditos a cada 5 min')).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Iniciar gravação' })).toBeEnabled()
    expect(screen.getByText(/Parar gravação/)).toBeInTheDocument()
  })

  it('valida o título e a URL antes de enviar', async () => {
    await loginAsDemo()
    const { user } = renderRoutes(routes, '/capturas/nova')

    await fill(user, '', 'imobiliaria-exemplo.com.br/anuncio')
    await user.click(screen.getByRole('button', { name: 'Capturar a tela' }))

    expect(await screen.findByText('Informe o título do registro.')).toBeInTheDocument()
    expect(
      screen.getByText('Informe o endereço completo, começando com http:// ou https://.'),
    ).toBeInTheDocument()
    expect(screen.getByLabelText('Título do Registro')).toHaveAttribute('aria-invalid', 'true')
  })

  it('inicia a gravação com o tipo e a Idempotency-Key, e abre a captura', async () => {
    await loginAsDemo()
    const posts = recordPosts()
    const { user, router } = renderRoutes(routes, '/capturas/nova')

    await user.click(await screen.findByRole('radio', { name: /Vídeo/ }))
    await fill(user, '  Anúncio   do imóvel ', 'https://imobiliaria-exemplo.com.br/anuncio/4821')
    await user.click(screen.getByRole('button', { name: 'Iniciar gravação' }))

    expect(await screen.findByText('sessão de captura')).toBeInTheDocument()
    expect(router.state.location.pathname).toBe(`/capturas/${mockCaptureId(1)}/sessao`)
    expect(router.state.location.state).toEqual({ title: 'Anúncio do imóvel' })
    expect(posts).toEqual([
      {
        key: expect.stringMatching(/^[A-Za-z0-9_-]+$/),
        body: {
          type: 'VIDEO',
          title: 'Anúncio do imóvel',
          url: 'https://imobiliaria-exemplo.com.br/anuncio/4821',
        },
      },
    ])
    server.events.removeAllListeners()
  })

  it('sem vaga: explica, e tentar de novo reusa a mesma Idempotency-Key', async () => {
    await loginAsDemo()
    const posts = recordPosts()
    const { user } = renderRoutes(routes, '/capturas/nova')

    await fill(user, 'Anúncio', 'https://sem-vaga.exemplo.com.br/anuncio')
    await user.click(screen.getByRole('button', { name: 'Capturar a tela' }))
    expect(
      await screen.findByText(/Todas as capturas simultâneas estão em uso/),
    ).toBeInTheDocument()
    // O 503 previsto não mostra o aviso genérico de erro no servidor.
    expect(screen.queryByText('Algo deu errado')).not.toBeInTheDocument()

    await user.click(screen.getByRole('button', { name: 'Capturar a tela' }))
    await waitFor(() => expect(posts).toHaveLength(2))
    expect(posts[1]!.key).toBe(posts[0]!.key)
    server.events.removeAllListeners()
  })

  it('endereço interno: o erro aparece no campo da URL', async () => {
    await loginAsDemo()
    const { user } = renderRoutes(routes, '/capturas/nova')

    await fill(user, 'Painel do roteador', 'http://192.168.0.1/admin')
    await user.click(screen.getByRole('button', { name: 'Capturar a tela' }))

    expect(await screen.findByText(/Este endereço não pode ser capturado/)).toBeInTheDocument()
    expect(screen.getByLabelText('URL do site')).toHaveAttribute('aria-invalid', 'true')
  })

  it('sem saldo: avisa, leva para a compra e não deixa iniciar', async () => {
    await loginAsNewUser('sem-saldo@veridt.test')
    const { user } = renderRoutes(routes, '/capturas/nova')

    expect(await screen.findByText('Você não tem créditos suficientes')).toBeInTheDocument()
    expect(screen.getByText(/saldo da organização ativa é de 0 créditos/)).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Capturar a tela' })).toBeDisabled()

    await user.click(screen.getByRole('link', { name: 'Comprar créditos' }))
    expect(await screen.findByText('tela de créditos')).toBeInTheDocument()
  })

  it('o 402 do backend vale mesmo sem o saldo na tela, só para o tipo recusado', async () => {
    await loginAsDemo()
    server.use(
      http.get('*/api/credits/balance', () =>
        HttpResponse.json({ status: 503, code: 'INDISPONIVEL' }, { status: 503 }),
      ),
      http.post('*/api/captures', () =>
        HttpResponse.json(
          { status: 402, code: 'SALDO_INSUFICIENTE', message: 'Saldo insuficiente.', errors: [] },
          { status: 402 },
        ),
      ),
    )
    const { user } = renderRoutes(routes, '/capturas/nova')
    await user.click(await screen.findByRole('radio', { name: /Vídeo/ }))

    await fill(user, 'Anúncio', 'https://imobiliaria-exemplo.com.br/anuncio/4821')
    await user.click(screen.getByRole('button', { name: 'Iniciar gravação' }))

    expect(await screen.findByText('Você não tem créditos suficientes')).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Iniciar gravação' })).toBeDisabled()

    await user.click(screen.getByRole('radio', { name: /Tela/ }))
    expect(screen.getByRole('button', { name: 'Capturar a tela' })).toBeEnabled()
  })

  it('volta preenchido de "Tentar de novo", com o tipo', async () => {
    await loginAsDemo()
    // Como na tela de fim da captura: chega de outra rota, com os dados no estado.
    const { router } = renderRoutes(routes, '/creditos')
    await router.navigate('/capturas/nova', {
      state: { title: 'Anúncio', url: 'https://nao-abre.exemplo.com.br', type: 'VIDEO' },
    })

    expect(await screen.findByLabelText('Título do Registro')).toHaveValue('Anúncio')
    expect(screen.getByLabelText('URL do site')).toHaveValue('https://nao-abre.exemplo.com.br')
    expect(screen.getByRole('radio', { name: /Vídeo/ })).toBeChecked()
  })
})
