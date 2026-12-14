import { confirmMockEmail, DEMO_USER } from '@/mocks/handlers/auth'
import { http } from '@/shared/api/http'

/** Abre a sessão simulada do usuário de demonstração (mocks MSW). */
export async function loginAsDemo() {
  await http.post('/auth/login', { email: DEMO_USER.email, password: DEMO_USER.password })
}

/** Cria uma conta comum (sem créditos nos mocks), confirma o e-mail e entra com ela. */
export async function loginAsNewUser(email: string) {
  const password = 'Senha#Forte1'
  await http.post('/auth/register', {
    type: 'COMUM',
    fullName: 'Conta de Teste',
    email,
    password,
    cpf: '11144477735',
  })
  confirmMockEmail(email)
  await http.post('/auth/login', { email, password })
}

/** Cria uma conta de advogado com uma inscrição principal (12345/BA) e entra com ela. */
export async function loginAsNewLawyer(email: string) {
  const password = 'Senha#Forte1'
  await http.post('/auth/register', {
    type: 'ADVOGADO',
    fullName: 'Advogada de Teste',
    email,
    password,
    cpf: '21875312609',
    oabRegistrations: [{ number: '12345', state: 'BA', type: 'PRINCIPAL' }],
  })
  confirmMockEmail(email)
  await http.post('/auth/login', { email, password })
}

/** Saldo de créditos da sessão (`GET /api/credits/balance`). */
export async function sessionBalance() {
  const { data } = await http.get<{ balance: number }>('/credits/balance')
  return data.balance
}
