import { expect, test, type Browser, type Page } from '@playwright/test'

import { confirmedAccount, loginThroughUi, mailToken, PASSWORD, randomCpf } from './helpers.js'

// Backend real (ver e2e/playwright.real.config.ts): criar escritório → convidar uma pessoa sem
// conta e outra com conta → cadastro e aceite pelos links do Mailpit → papéis e remoção.

async function newPage(browser: Browser) {
  const context = await browser.newContext({ baseURL: test.info().project.use.baseURL })
  return context.newPage()
}

const switcher = (page: Page) => page.getByRole('button', { name: /^Organização ativa/ })

async function invite(page: Page, email: string, role: 'Registrador' | 'Consulta') {
  await page.getByRole('button', { name: 'Convidar' }).click()
  const dialog = page.getByRole('dialog', { name: 'Convidar membro' })
  await dialog.getByLabel('E-mail').fill(email)
  await dialog.getByRole('combobox', { name: 'Papel' }).click()
  await page.getByRole('option', { name: role }).click()
  await dialog.getByRole('button', { name: 'Enviar convite' }).click()
  await expect(dialog).toBeHidden()
  await expect(
    page.getByRole('list', { name: 'Convites pendentes' }).getByText(email),
  ).toBeVisible()
}

test('escritório, convites, cadastro pelo convite, papéis e remoção', async ({
  page,
  request,
  browser,
}) => {
  test.setTimeout(180_000)
  const office = `Escritório E2E ${Date.now()}`

  // Administrador cria o escritório pelo seletor de organizações.
  const admin = await confirmedAccount(page, request, 'admin', 'Pessoa Administradora')
  await loginThroughUi(page, admin)
  await switcher(page).click()
  await page.getByRole('menuitem', { name: 'Criar escritório' }).click()
  const create = page.getByRole('dialog', { name: 'Criar escritório' })
  await create.getByLabel('Nome do escritório').fill(office)
  await create.getByRole('button', { name: 'Criar escritório' }).click()
  await expect(page).toHaveURL(/\/organizacao$/)
  await expect(page.getByRole('heading', { name: office })).toBeVisible()
  await expect(switcher(page)).toContainText(office)

  // Uma pessoa sem conta e outra que já tem conta.
  const newcomer = `e2e-convidada-${Date.now()}@veridt.test`
  const existingPage = await newPage(browser)
  const existing = await confirmedAccount(existingPage, request, 'existente', 'Pessoa Existente')
  await invite(page, newcomer, 'Registrador')
  await invite(page, existing, 'Consulta')

  // Sem conta: cadastro pelo link do convite, sem pedir o e-mail, e login direto.
  const newcomerPage = await newPage(browser)
  await newcomerPage.goto(`/convite?token=${await mailToken(request, newcomer, 'convite')}`)
  await newcomerPage.getByRole('button', { name: 'Criar conta' }).click()
  await expect(newcomerPage.getByLabel('E-mail')).toHaveCount(0)
  await newcomerPage.getByLabel('Nome completo').fill('Pessoa Convidada')
  await newcomerPage.getByLabel('CPF').fill(randomCpf())
  await newcomerPage.getByLabel('Senha', { exact: true }).fill(PASSWORD)
  await newcomerPage.getByLabel('Confirmar senha').fill(PASSWORD)
  await newcomerPage.getByRole('button', { name: 'Criar conta' }).click()
  await expect(newcomerPage.getByText('Você já faz parte da organização')).toBeVisible()
  await loginThroughUi(newcomerPage, newcomer)
  await switcher(newcomerPage).click()
  await expect(newcomerPage.getByRole('menuitemradio', { name: new RegExp(office) })).toBeVisible()

  // Com conta: entra pelo link (que leva ao login) e aceita.
  const existingToken = await mailToken(request, existing, 'convite')
  await existingPage.goto(`/convite?token=${existingToken}`)
  await existingPage.getByRole('link', { name: 'Já tenho conta: entrar' }).click()
  await existingPage.getByLabel('E-mail').fill(existing)
  await existingPage.getByLabel('Senha', { exact: true }).fill(PASSWORD)
  await existingPage.getByRole('button', { name: 'Entrar' }).click()
  await existingPage.getByRole('button', { name: 'Aceitar convite' }).click()
  await expect(existingPage).toHaveURL(/\/registros$/)
  await expect(switcher(existingPage)).toContainText(office)
  await expect(switcher(existingPage)).toContainText('Consulta')

  // De volta ao administrador: três membros, um papel trocado e um removido.
  await page.reload()
  const members = page.getByRole('list', { name: 'Membros' })
  await expect(members.getByRole('listitem')).toHaveCount(3)
  await expect(page.getByText('Nenhum convite pendente.')).toBeVisible()

  await members.getByRole('combobox', { name: 'Papel de Pessoa Convidada' }).click()
  await page.getByRole('option', { name: 'Consulta' }).click()
  await page
    .getByRole('dialog', { name: 'Mudar o papel?' })
    .getByRole('button', { name: 'Mudar papel' })
    .click()
  await expect(members.getByRole('combobox', { name: 'Papel de Pessoa Convidada' })).toHaveText(
    'Consulta',
  )

  await members.getByRole('button', { name: 'Remover Pessoa Existente' }).click()
  await page
    .getByRole('dialog', { name: 'Remover membro?' })
    .getByRole('button', { name: 'Remover' })
    .click()
  await expect(members.getByRole('listitem')).toHaveCount(2)

  // Remover encerra as sessões: a pessoa removida volta para o login.
  await existingPage.reload()
  await expect(existingPage).toHaveURL(/\/login/)
})
