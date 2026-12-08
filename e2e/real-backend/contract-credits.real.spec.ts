import { expect, test } from '@playwright/test'

import { confirmedAccount, loginThroughUi, writeHeaders } from './helpers.js'

// Backend real de uma instalação dedicada (INSTALLATION_MODE=DEDICATED, PAYMENT_PROVIDER=contract),
// rodado com E2E_CREDITS_CONTRACT=true: a instalação não vende créditos; o administrador os
// concede, com justificativa. O backend recusa `contract` no modo compartilhado, e o dedicado
// exige banco próprio, assinatura REMOTE e TSA RFC 3161: por isso o teste fica desligado no dia
// a dia. Nele, o cadastro é só por convite: defina E2E_CONTRACT_ADMIN_EMAIL com o administrador
// da instalação (senha Senha#Forte1).
test.skip(
  process.env.E2E_CREDITS_CONTRACT !== 'true',
  'precisa do backend com PAYMENT_PROVIDER=contract',
)

test('créditos por contrato: concessão pelo administrador e compra indisponível', async ({
  page,
  request,
}) => {
  const email =
    process.env.E2E_CONTRACT_ADMIN_EMAIL ??
    (await confirmedAccount(page, request, 'contrato', 'Pessoa E2E Contrato'))
  await loginThroughUi(page, email, '/creditos')

  await expect(page.getByRole('heading', { name: 'Créditos', exact: true })).toBeVisible()
  await expect(
    page.getByRole('navigation', { name: 'Navegação principal' }).getByRole('link', {
      name: 'Créditos',
      exact: true,
    }),
  ).toBeVisible()
  await expect(page.getByText('Nenhuma concessão ainda.')).toBeVisible()

  await page.getByLabel('Quantidade').fill('100')
  await page.getByLabel('Justificativa').fill('Cota E2E do contrato')
  await page.getByRole('button', { name: 'Conceder créditos' }).click()

  const grants = page.getByRole('list', { name: 'Concessões' })
  await expect(grants.getByText('+100 créditos')).toBeVisible()
  await expect(grants.getByText(/concedida por você/)).toBeVisible()
  await expect(page.getByTestId('saldo-creditos')).toHaveText('Créditos: 100')

  // A compra responde 422 COMPRA_INDISPONIVEL e os pacotes vêm vazios.
  const organizations = (await (await page.request.get('/api/organizations')).json()) as Array<{
    id: string
    active: boolean
  }>
  const active = organizations.find((o) => o.active)!.id
  expect(await (await page.request.get('/api/credits/packages')).json()).toEqual([])
  const purchase = await page.request.post('/api/credits/purchases', {
    headers: { ...(await writeHeaders(page, active)), 'Idempotency-Key': crypto.randomUUID() },
    data: {
      packageId: 'BASICO',
      method: 'PIX',
      billing: {
        fullName: 'Pessoa E2E Contrato',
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
  expect(purchase.status()).toBe(422)
  expect(((await purchase.json()) as { code: string }).code).toBe('COMPRA_INDISPONIVEL')
})
