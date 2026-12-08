import { expect, test, type Page } from '@playwright/test'

// Roda com VITE_ENABLE_MOCKS=true: o MSW simula a API e o WebSocket da captura ao vivo.
const DEMO = { email: 'demo@veridt.test', password: 'senha-demo-123' }

async function login(page: Page) {
  await page.goto('/login?redirect=%2Fcapturas%2Fnova')
  await page.getByLabel('E-mail').fill(DEMO.email)
  await page.getByLabel('Senha', { exact: true }).fill(DEMO.password)
  await page.getByRole('button', { name: 'Entrar' }).click()
  await expect(page.getByRole('heading', { name: 'Iniciar Registro de Conteúdo' })).toBeVisible()
}

test('tela: captura sozinha e abre o registro com a imagem', async ({ page }) => {
  await login(page)
  await expect(page.getByText('A captura de tela consome 1 crédito')).toBeVisible()
  await expect(page.getByTestId('saldo-creditos')).toHaveText('Créditos: 10')

  await page.getByLabel('Título do Registro').fill('Termos de uso da loja')
  await page.getByLabel('URL do site').fill('https://loja-exemplo.com.br/termos')
  await page.getByRole('button', { name: 'Capturar a tela' }).click()

  // O crédito sai ao iniciar; a página abre o registro quando a imagem fica salva.
  await expect(page.getByTestId('saldo-creditos')).toHaveText('Créditos: 9')
  await expect(page).toHaveURL(/\/registros\/[0-9a-f-]+$/)
  const sheet = page.getByRole('dialog', { name: /Registro #/ })
  await expect(sheet.getByText('imagem-0001.png')).toBeVisible()
})

test('vídeo: grava ao vivo, para e mostra o resumo', async ({ page }) => {
  await login(page)
  await page.getByRole('radio', { name: /Vídeo/ }).check()
  await expect(page.getByText('A gravação consome 2 créditos a cada 5 min')).toBeVisible()

  await page.getByLabel('Título do Registro').fill('Anúncio do imóvel da Rua das Flores')
  await page.getByLabel('URL do site').fill('https://imobiliaria-exemplo.com.br/anuncio/4821')
  await page.getByRole('button', { name: 'Iniciar gravação' }).click()

  await expect(page).toHaveURL(/\/capturas\/[0-9a-f-]+\/sessao$/)
  await expect(page.getByText('Gravando', { exact: true })).toBeVisible()
  await expect(page.getByTestId('saldo-creditos')).toHaveText('Créditos: 8')
  await expect(page.getByLabel(/Navegador remoto/)).toHaveAttribute('tabindex', '0')

  await page.getByRole('button', { name: 'Parar gravação' }).click()

  await expect(page.getByRole('heading', { name: 'Gravação concluída' })).toBeVisible()
  await page.getByRole('link', { name: 'Ver registro' }).click()
  await expect(page.getByRole('dialog', { name: /Registro #/ })).toBeVisible()
})

test('página que não abre: estorna o crédito e volta ao formulário preenchido', async ({
  page,
}) => {
  await login(page)
  await page.getByLabel('Título do Registro').fill('Loja fora do ar')
  await page.getByLabel('URL do site').fill('https://nao-abre.exemplo.com.br/produto')
  // Enviar com Enter, como no teclado.
  await page.getByLabel('URL do site').press('Enter')

  await expect(page.getByRole('heading', { name: 'Não foi possível abrir a página' })).toBeVisible()
  await expect(page.getByText(/O crédito foi estornado/)).toBeVisible()
  await expect(page.getByTestId('saldo-creditos')).toHaveText('Créditos: 10')

  await page.getByRole('button', { name: 'Tentar de novo' }).click()
  await expect(page).toHaveURL(/\/capturas\/nova$/)
  await expect(page.getByLabel('URL do site')).toHaveValue(
    'https://nao-abre.exemplo.com.br/produto',
  )
})
