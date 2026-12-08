import { readFile } from 'node:fs/promises'

import { expect, test } from '@playwright/test'

import { confirmedAccount, loginThroughUi } from './helpers.js'

// Backend real (ver e2e/playwright.real.config.ts): a auditoria da organização pessoal é
// verificada (cadeia íntegra) e exportada em NDJSON, um evento por linha.
test('verifica e exporta a auditoria da organização', async ({ page, request }) => {
  const email = await confirmedAccount(page, request, 'auditoria', 'Pessoa E2E Auditoria')
  await loginThroughUi(page, email, '/organizacao')

  await expect(page.getByText('A organização pessoal é só sua')).toBeVisible()
  await page.getByRole('button', { name: 'Verificar integridade' }).click()
  await expect(page.getByText('Cadeia íntegra')).toBeVisible()

  const download = page.waitForEvent('download')
  await page.getByRole('button', { name: 'Exportar (NDJSON)' }).click()
  const file = await download
  expect(file.suggestedFilename()).toMatch(/^auditoria-[0-9a-f-]{36}\.ndjson$/)
  const lines = (await readFile((await file.path())!, 'utf8')).trim().split('\n')
  expect(lines.length).toBeGreaterThan(0)
  for (const line of lines) expect(() => JSON.parse(line) as unknown).not.toThrow()
})
