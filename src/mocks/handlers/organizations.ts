import { http, HttpResponse } from 'msw'

import {
  ROLE_PERMISSIONS,
  type Organization,
  type Permission,
  type Role,
} from '@/features/organizations'
import { ORGANIZATION_HEADER } from '@/shared/api/active-organization'

import { problem } from '../utils'
import { DEMO_USER, getSessionUser } from './auth'

/**
 * Organizações em memória, como o módulo `organization` do backend. Também guarda o saldo de
 * créditos (que é da organização) e aplica as permissões usadas pelos outros mocks.
 * O usuário demo tem a pessoal, um escritório (registrador) e uma instituição (consulta).
 * Contas novas só têm a pessoal.
 */

type Membership = Omit<Organization, 'active'>

export const MOCK_OFFICE_ID = '00000000-0000-4000-a000-0000000000e1'
export const MOCK_INSTITUTION_ID = '00000000-0000-4000-a000-0000000000f1'

/** ID da organização pessoal de um usuário dos mocks. */
export const personalOrganizationId = (userId: string) => userId.replace('-8000-', '-a000-')

/** O demo é sempre o primeiro usuário criado pelo mock de autenticação. */
export const MOCK_DEMO_PERSONAL_ID = '00000000-0000-4000-a000-000000000001'

const memberships = new Map<string, Membership[]>()
/** Última escolha de cada usuário: o login volta para ela. */
const selected = new Map<string, string>()
const balances = new Map<string, number>()

export function resetOrganizationsMock() {
  memberships.clear()
  selected.clear()
  balances.clear()
  balances.set(MOCK_DEMO_PERSONAL_ID, 10)
  balances.set(MOCK_OFFICE_ID, 25)
}
resetOrganizationsMock()

function membershipsOf(user: { id: string; email: string }) {
  let list = memberships.get(user.id)
  if (!list) {
    list = [
      { id: personalOrganizationId(user.id), type: 'PESSOAL', name: null, role: 'ADMINISTRADOR' },
    ]
    if (user.email === DEMO_USER.email) {
      list.push(
        { id: MOCK_OFFICE_ID, type: 'ESCRITORIO', name: 'Escritório Exemplo', role: 'REGISTRADOR' },
        {
          id: MOCK_INSTITUTION_ID,
          type: 'INSTITUICAO_PUBLICA',
          name: 'Instituição Exemplo',
          role: 'CONSULTA',
        },
      )
    }
    memberships.set(user.id, list)
  }
  return list
}

function activeMembership(user: { id: string; email: string }) {
  const list = membershipsOf(user)
  return list.find((m) => m.id === selected.get(user.id)) ?? list[0]!
}

/** Testes: muda o papel do usuário da sessão numa organização, ou remove a participação. */
export function setMockMembership(organizationId: string, role: Role | null) {
  const user = getSessionUser()
  if (!user) return
  const list = membershipsOf(user)
  const index = list.findIndex((m) => m.id === organizationId)
  if (index < 0) return
  if (role) list[index] = { ...list[index]!, role }
  else list.splice(index, 1)
}

export const getBalance = (organizationId: string) => balances.get(organizationId) ?? 0

export function addCredits(organizationId: string, credits: number) {
  balances.set(organizationId, getBalance(organizationId) + credits)
}

/** Desconta créditos; `false` se o saldo não cobrir (o saldo não muda). */
export function spendCredits(organizationId: string, credits: number) {
  if (getBalance(organizationId) < credits) return false
  balances.set(organizationId, getBalance(organizationId) - credits)
  return true
}

const unauthenticated = () => problem(401, 'NAO_AUTENTICADO', 'Autenticação necessária.')

/**
 * Sessão, organização ativa e permissão de uma requisição, ou a resposta de erro. O 409 do
 * cabeçalho é uma suposição: o backend ainda não valida `X-Organizacao-Id`.
 */
export function authorize(request: Request, permission: Permission) {
  const user = getSessionUser()
  if (!user) return unauthenticated()
  const active = activeMembership(user)
  const header = request.headers.get(ORGANIZATION_HEADER)
  if (header && header !== active.id) {
    return problem(409, 'ORGANIZACAO_ATIVA_ALTERADA', 'A organização ativa da sessão mudou.')
  }
  if (!ROLE_PERMISSIONS[active.role].includes(permission)) {
    return problem(403, 'PERMISSAO_NEGADA', 'Permissão negada.')
  }
  return { user, organizationId: active.id }
}

export const organizationsHandlers = [
  http.get('*/api/organizations', () => {
    const user = getSessionUser()
    if (!user) return unauthenticated()
    const activeId = activeMembership(user).id
    return HttpResponse.json(membershipsOf(user).map((m) => ({ ...m, active: m.id === activeId })))
  }),

  http.put('*/api/organizations/active', async ({ request }) => {
    const user = getSessionUser()
    if (!user) return unauthenticated()
    const { organizationId } = (await request.json()) as { organizationId: string }
    const membership = membershipsOf(user).find((m) => m.id === organizationId)
    if (!membership) {
      return problem(404, 'ORGANIZACAO_NAO_ENCONTRADA', 'Organização não encontrada.')
    }
    selected.set(user.id, membership.id)
    return HttpResponse.json({ ...membership, active: true })
  }),
]
