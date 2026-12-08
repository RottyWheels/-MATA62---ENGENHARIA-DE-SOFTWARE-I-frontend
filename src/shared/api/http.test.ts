import { http as mswHttp, HttpResponse } from 'msw'
import { toast } from 'sonner'
import { describe, expect, it, vi } from 'vitest'

import { server } from '@/mocks/server'

import { setDisplayedOrganizationId } from './active-organization'
import { buildLoginRedirect, http, setUnauthorizedHandler } from './http'

const url = (path: string) => new URL(`/api${path}`, window.location.origin).toString()

describe('http', () => {
  it('usa /api como base e envia cookies', () => {
    expect(http.defaults.baseURL).toBe('/api')
    expect(http.defaults.withCredentials).toBe(true)
    expect(http.defaults.xsrfCookieName).toBe('XSRF-TOKEN')
    expect(http.defaults.xsrfHeaderName).toBe('X-XSRF-TOKEN')
  })

  it('redireciona para o login em 401 de endpoints comuns', async () => {
    const redirect = vi.fn()
    setUnauthorizedHandler(redirect)
    server.use(mswHttp.get(url('/registros'), () => new HttpResponse(null, { status: 401 })))

    await expect(http.get('/registros')).rejects.toThrow()
    expect(redirect).toHaveBeenCalledWith('/login')
  })

  it('não redireciona em 401 de /me (tratado pelo RequireAuth)', async () => {
    const redirect = vi.fn()
    setUnauthorizedHandler(redirect)
    server.use(mswHttp.get(url('/me'), () => new HttpResponse(null, { status: 401 })))

    await expect(http.get('/me')).rejects.toThrow()
    expect(redirect).not.toHaveBeenCalled()
  })

  it('mostra toast em 403', async () => {
    const spy = vi.spyOn(toast, 'error')
    server.use(mswHttp.get(url('/x'), () => new HttpResponse(null, { status: 403 })))

    await expect(http.get('/x')).rejects.toThrow()
    expect(spy).toHaveBeenCalledWith('Acesso negado', expect.anything())
  })

  it('não mostra "Acesso negado" no 403 de e-mail não confirmado (tratado pelo login)', async () => {
    const spy = vi.spyOn(toast, 'error')
    server.use(
      mswHttp.post(url('/auth/login'), () =>
        HttpResponse.json({ status: 403, code: 'EMAIL_NAO_CONFIRMADO' }, { status: 403 }),
      ),
    )

    await expect(http.post('/auth/login', {})).rejects.toThrow()
    expect(spy).not.toHaveBeenCalled()
  })

  it('manda X-Organizacao-Id em membros e convites, mas não na lista nem na troca', async () => {
    const headers = new Map<string, string | null>()
    server.use(
      mswHttp.all(url('/organizations*'), ({ request }) => {
        headers.set(
          `${request.method} ${new URL(request.url).pathname}`,
          request.headers.get('X-Organizacao-Id'),
        )
        return new HttpResponse(null, { status: 204 })
      }),
    )
    setDisplayedOrganizationId('org-1')
    try {
      await http.get('/organizations')
      await http.put('/organizations/active', {})
      await http.post('/organizations', {})
      await http.post('/organizations/active/invitations', {})
      await http.put('/organizations/active/members/u1/role', {})
    } finally {
      setDisplayedOrganizationId(undefined)
    }

    expect(Object.fromEntries(headers)).toEqual({
      'GET /api/organizations': null,
      'PUT /api/organizations/active': null,
      'POST /api/organizations': null,
      'POST /api/organizations/active/invitations': 'org-1',
      'PUT /api/organizations/active/members/u1/role': 'org-1',
    })
  })

  it('monta o redirect com a rota atual', () => {
    expect(buildLoginRedirect({ pathname: '/registros/1', search: '?a=1', hash: '' })).toBe(
      '/login?redirect=%2Fregistros%2F1%3Fa%3D1',
    )
    expect(buildLoginRedirect({ pathname: '/', search: '', hash: '' })).toBe('/login')
  })
})
