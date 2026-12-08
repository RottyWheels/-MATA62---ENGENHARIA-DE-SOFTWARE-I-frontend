import { expect, type APIRequestContext, type Page } from '@playwright/test'

// Ajudantes dos testes contra o backend real.
export const MAILPIT = process.env.MAILPIT_URL ?? 'http://localhost:8025'
export const PASSWORD = 'Senha#Forte1'

/** CPF válido e aleatório: o backend não aceita o mesmo CPF em duas contas. */
export function randomCpf() {
  const digits = Array.from({ length: 9 }, () => Math.floor(Math.random() * 10))
  for (const length of [9, 10]) {
    const sum = digits.reduce((acc, d, i) => acc + d * (length + 1 - i), 0)
    digits.push(((sum * 10) % 11) % 10)
  }
  return digits.join('')
}

/** Cabeçalhos de escrita: CSRF do cookie e, se dada, a organização ativa. */
export async function writeHeaders(page: Page, organizationId?: string) {
  await page.request.get('/api/auth/csrf')
  const cookies = await page.context().cookies()
  const xsrf = cookies.find((c) => c.name === 'XSRF-TOKEN')?.value ?? ''
  return {
    'X-XSRF-TOKEN': decodeURIComponent(xsrf),
    ...(organizationId && { 'X-Organizacao-Id': organizationId }),
  }
}

/**
 * Token do último e-mail para `to` cujo link casa com `link` (ex.: `confirmar-email`). O token do
 * convite tem ponto (`<id>.<segredo>`).
 */
export async function mailToken(request: APIRequestContext, to: string, link: string) {
  const pattern = new RegExp(link + String.raw`\?token=([\w.-]+)`)
  let token: string | undefined
  await expect
    .poll(
      async () => {
        const search = await request.get(`${MAILPIT}/api/v1/search`, {
          params: { query: `to:"${to}"` },
        })
        const { messages } = (await search.json()) as { messages: Array<{ ID: string }> }
        for (const { ID } of messages) {
          const message = await request.get(`${MAILPIT}/api/v1/message/${ID}`)
          const { Text, HTML } = (await message.json()) as { Text: string; HTML: string }
          token = pattern.exec(`${Text}\n${HTML}`)?.[1]
          if (token) return true
        }
        return false
      },
      { message: `e-mail com ${link} para ${to}`, timeout: 30_000 },
    )
    .toBe(true)
  return token!
}

/** Conta comum já confirmada (pela API e pelo link do Mailpit), sem login. */
export async function confirmedAccount(
  page: Page,
  request: APIRequestContext,
  prefix: string,
  fullName = 'Pessoa E2E',
) {
  const email = `e2e-${prefix}-${Date.now()}@veridt.test`
  const register = await page.request.post('/api/auth/register', {
    headers: await writeHeaders(page),
    data: { type: 'COMUM', fullName, email, password: PASSWORD, cpf: randomCpf() },
  })
  expect(register.status(), await register.text()).toBeLessThan(300)
  const confirm = await page.request.post('/api/auth/email-confirmation/confirm', {
    headers: await writeHeaders(page),
    data: { token: await mailToken(request, email, 'confirmar-email') },
  })
  expect(confirm.ok(), await confirm.text()).toBe(true)
  return email
}

/** Login pela tela; `redirect` é o destino depois de entrar. */
export async function loginThroughUi(page: Page, email: string, redirect = '/registros') {
  await page.goto(`/login?redirect=${encodeURIComponent(redirect)}`)
  await page.getByLabel('E-mail').fill(email)
  await page.getByLabel('Senha', { exact: true }).fill(PASSWORD)
  await page.getByRole('button', { name: 'Entrar' }).click()
}
