import { expect, test, type APIRequestContext, type Page } from '@playwright/test'

// Backend real (ver e2e/playwright.real.config.ts), com o Chromium da captura acessando a
// internet: conta com créditos → captura de tela → gravação ao vivo → parar → registros.
// O backend precisa aceitar a origem do WebSocket: CAPTURE_ALLOWED_ORIGINS com
// http://localhost:5174.
const MAILPIT = process.env.MAILPIT_URL ?? 'http://localhost:8025'
/** Página pública e estável para o navegador da captura abrir. */
const SITE = process.env.CAPTURE_TEST_URL ?? 'https://example.com/'

/** CPF válido e aleatório: o backend não aceita o mesmo CPF em duas contas. */
function randomCpf() {
  const digits = Array.from({ length: 9 }, () => Math.floor(Math.random() * 10))
  for (const length of [9, 10]) {
    const sum = digits.reduce((acc, d, i) => acc + d * (length + 1 - i), 0)
    digits.push(((sum * 10) % 11) % 10)
  }
  return digits.join('')
}

/** Cabeçalhos de escrita: CSRF do cookie e, se dada, a organização ativa. */
async function writeHeaders(page: Page, organizationId?: string) {
  await page.request.get('/api/auth/csrf')
  const cookies = await page.context().cookies()
  const xsrf = cookies.find((c) => c.name === 'XSRF-TOKEN')?.value ?? ''
  return {
    'X-XSRF-TOKEN': decodeURIComponent(xsrf),
    ...(organizationId && { 'X-Organizacao-Id': organizationId }),
  }
}

async function confirmationToken(request: APIRequestContext, to: string) {
  let token: string | undefined
  await expect
    .poll(
      async () => {
        const search = await request.get(`${MAILPIT}/api/v1/search`, {
          params: { query: `to:"${to}"` },
        })
        const { messages } = (await search.json()) as { messages: Array<{ ID: string }> }
        if (!messages[0]) return false
        const message = await request.get(`${MAILPIT}/api/v1/message/${messages[0].ID}`)
        const { Text, HTML } = (await message.json()) as { Text: string; HTML: string }
        token = /confirmar-email\?token=([\w-]+)/.exec(`${Text}\n${HTML}`)?.[1]
        return !!token
      },
      { message: `e-mail de confirmação para ${to}`, timeout: 30_000 },
    )
    .toBe(true)
  return token!
}

/** Conta confirmada, logada pela tela, com 50 créditos (pacote Médio, pagamento simulado). */
async function accountWithCredits(page: Page, request: APIRequestContext) {
  const email = `e2e-captura-${Date.now()}@veridt.test`
  const password = 'Senha#Forte1'

  const register = await page.request.post('/api/auth/register', {
    headers: await writeHeaders(page),
    data: { type: 'COMUM', fullName: 'Pessoa E2E Captura', email, password, cpf: randomCpf() },
  })
  expect(register.status(), await register.text()).toBeLessThan(300)
  const confirm = await page.request.post('/api/auth/email-confirmation/confirm', {
    headers: await writeHeaders(page),
    data: { token: await confirmationToken(request, email) },
  })
  expect(confirm.ok(), await confirm.text()).toBe(true)

  await page.goto('/login?redirect=%2Fcapturas%2Fnova')
  await page.getByLabel('E-mail').fill(email)
  await page.getByLabel('Senha', { exact: true }).fill(password)
  await page.getByRole('button', { name: 'Entrar' }).click()
  await expect(page.getByRole('heading', { name: 'Iniciar Registro de Conteúdo' })).toBeVisible()

  const organizations = (await (await page.request.get('/api/organizations')).json()) as Array<{
    id: string
    active: boolean
  }>
  const active = organizations.find((o) => o.active)!.id
  const purchase = await page.request.post('/api/credits/purchases', {
    headers: { ...(await writeHeaders(page, active)), 'Idempotency-Key': crypto.randomUUID() },
    data: {
      packageId: 'MEDIO',
      method: 'PIX',
      billing: {
        fullName: 'Pessoa E2E Captura',
        email,
        phone: '71998765432',
        cpf: '52998224725',
        cep: '40170115',
        street: 'Av. Adhemar de Barros',
        number: '500',
        neighborhood: 'Ondina',
        city: 'Salvador',
        state: 'BA',
      },
    },
  })
  expect(purchase.ok(), await purchase.text()).toBe(true)
  const { id } = (await purchase.json()) as { id: string }
  const approval = await page.request.post(`/api/credits/payments/${id}/simulation`, {
    headers: await writeHeaders(page, active),
    data: { approved: true },
  })
  expect(approval.ok(), await approval.text()).toBe(true)

  await page.reload()
  await expect(page.getByTestId('saldo-creditos')).toHaveText('Créditos: 50')
}

test('tela e vídeo de ponta a ponta com o backend real', async ({ page, request }) => {
  test.setTimeout(240_000)
  await accountWithCredits(page, request)

  // Tela: 1 crédito ao iniciar; a imagem é tirada sozinha e o registro abre.
  await page.getByLabel('Título do Registro').fill('E2E tela')
  await page.getByLabel('URL do site').fill(SITE)
  await page.getByRole('button', { name: 'Capturar a tela' }).click()
  await expect(page).toHaveURL(/\/capturas\/[0-9a-f-]{36}\/sessao$/)
  await expect(page).toHaveURL(/\/registros\/[0-9a-f-]{36}$/, { timeout: 90_000 })
  const sheet = page.getByRole('dialog', { name: /Registro #/ })
  await expect(sheet.getByText(/imagem-0001\.png/)).toBeVisible()
  await expect(page.getByTestId('saldo-creditos')).toHaveText('Créditos: 49')

  // Ancoragem (carimbo do tempo) e relatório em PDF: o painel vê a ancoragem chegar.
  await expect(sheet.getByText('Ancorado', { exact: true })).toBeVisible({ timeout: 90_000 })
  const report = page.waitForEvent('download')
  await sheet.getByRole('button', { name: 'Gerar relatório' }).click()
  expect((await report).suggestedFilename()).toMatch(/\.pdf$/)
  const zip = page.waitForEvent('download')
  await sheet.getByRole('button', { name: 'Exportar ZIP' }).click()
  expect((await zip).suggestedFilename()).toMatch(/\.zip$/)
  await page.keyboard.press('Escape')

  // Vídeo: 2 créditos ao iniciar; a página aparece ao vivo e aceita clique e rolagem.
  await page
    .getByRole('navigation', { name: 'Navegação principal' })
    .getByRole('link', { name: 'Novo Registro' })
    .click()
  await page.getByRole('radio', { name: /Vídeo/ }).check()
  await page.getByLabel('Título do Registro').fill('E2E vídeo')
  await page.getByLabel('URL do site').fill(SITE)
  await page.getByRole('button', { name: 'Iniciar gravação' }).click()

  await expect(page.getByText('Gravando', { exact: true })).toBeVisible({ timeout: 60_000 })
  // O primeiro quadro tira a cobertura "Abrindo a página…".
  await expect(page.locator('[data-slot="browser-overlay"]')).toHaveCount(0, { timeout: 30_000 })
  const browser = page.getByLabel(/Navegador remoto/)
  await expect(browser).toHaveAttribute('tabindex', '0')
  await expect(page.getByTestId('saldo-creditos')).toHaveText('Créditos: 47')
  await browser.click({ position: { x: 200, y: 150 } })
  await browser.hover()
  await page.mouse.wheel(0, 400)

  // Grava pelo menos uma parte (30 s no backend) antes de parar.
  await expect(page.getByText('Partes salvas:').locator('..')).toContainText(/[1-9]/, {
    timeout: 60_000,
  })
  await page.getByRole('button', { name: 'Parar gravação' }).click()

  await expect(page.getByRole('heading', { name: 'Gravação concluída' })).toBeVisible({
    timeout: 60_000,
  })
  await expect(page.getByText(/Você parou a gravação/)).toBeVisible()
  await page.getByRole('link', { name: 'Ver registro' }).click()
  await expect(page.getByRole('dialog', { name: /Registro #/ })).toBeVisible()
  await expect(page.getByTestId('saldo-creditos')).toHaveText('Créditos: 47')
})
