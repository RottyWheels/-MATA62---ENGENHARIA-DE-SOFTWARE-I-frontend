import { delay, http, HttpResponse } from 'msw'

import type { RegisterRequest } from '@/features/auth'
import {
  ROLE_PERMISSIONS,
  type Invitation,
  type Member,
  type Organization,
  type OrganizationType,
  type Permission,
  type Role,
} from '@/features/organizations'
import { ORGANIZATION_HEADER } from '@/shared/api/active-organization'

import { problem } from '../utils'
import { createMockUser, DEMO_USER, endMockSession, getMockUserById, getSessionUser } from './auth'

/**
 * Organizações em memória, como o módulo `organization` do backend. Também guarda o saldo de
 * créditos (que é da organização) e aplica as permissões usadas pelos outros mocks.
 * O usuário demo tem a pessoal, um escritório (registrador), uma instituição (consulta) e um
 * escritório que administra, com outros membros e convites. Contas novas só têm a pessoal.
 */

type Membership = Omit<Organization, 'active'>

export const MOCK_OFFICE_ID = '00000000-0000-4000-a000-0000000000e1'
export const MOCK_INSTITUTION_ID = '00000000-0000-4000-a000-0000000000f1'
/** Escritório que o demo administra: a tela "Organização" tem membros e convites. */
export const MOCK_ADMIN_OFFICE_ID = '00000000-0000-4000-a000-0000000000d1'
/** Escritório que convida o demo (`/convite?token=MOCK_DEMO_INVITATION_TOKEN`). */
export const MOCK_INVITING_OFFICE_ID = '00000000-0000-4000-a000-0000000000c1'

/** Convite do escritório "Silva Advogados" para a conta demo, que já existe: aceita logado. */
export const MOCK_DEMO_INVITATION_TOKEN = 'convite-demo'
/** Convite para um e-mail sem conta: a pessoa se cadastra pelo link. */
export const MOCK_NEW_USER_INVITATION_TOKEN = 'convite-novo'
export const MOCK_NEW_USER_INVITATION_EMAIL = 'convidada@veridt.test'

const INVITATION_DAYS = 7
const DAY_MS = 24 * 60 * 60_000

/** ID da organização pessoal de um usuário dos mocks. */
export const personalOrganizationId = (userId: string) => userId.replace('-8000-', '-a000-')

/** O demo é sempre o primeiro usuário criado pelo mock de autenticação. */
export const MOCK_DEMO_PERSONAL_ID = '00000000-0000-4000-a000-000000000001'

type StoredOrganization = { type: OrganizationType; name: string }

/** Membro sem conta nos mocks: só aparece na lista de membros. */
type ExtraMember = Member

type StoredInvitation = Invitation & {
  organizationId: string
  token: string
  status: 'PENDENTE' | 'ACEITO' | 'REVOGADO'
}

const memberships = new Map<string, Membership[]>()
/** Última escolha de cada usuário: o login volta para ela. */
const selected = new Map<string, string>()
const balances = new Map<string, number>()
/** Organizações que não são pessoais. */
const organizations = new Map<string, StoredOrganization>()
const extraMembers = new Map<string, ExtraMember[]>()
const invitations: StoredInvitation[] = []
/** Quando o demo entrou em cada organização (a pessoal, no cadastro). */
const joinedAt = new Map<string, string>()
let nextOrganization = 1
/** Cadeias de auditoria quebradas de propósito (testes). */
const brokenAudit = new Map<string, { seq: number; reason: string }>()

function seedInvitation(
  organizationId: string,
  email: string,
  role: Role,
  createdAt: number,
  token: string = crypto.randomUUID(),
) {
  const invitation: StoredInvitation = {
    id: crypto.randomUUID(),
    organizationId,
    email,
    role,
    token,
    status: 'PENDENTE',
    createdAt: new Date(createdAt).toISOString(),
    expiresAt: new Date(createdAt + INVITATION_DAYS * DAY_MS).toISOString(),
    expired: false,
  }
  invitations.push(invitation)
  return invitation
}

export function resetOrganizationsMock() {
  memberships.clear()
  selected.clear()
  balances.clear()
  organizations.clear()
  extraMembers.clear()
  invitations.length = 0
  joinedAt.clear()
  brokenAudit.clear()
  nextOrganization = 1
  balances.set(MOCK_DEMO_PERSONAL_ID, 10)
  balances.set(MOCK_OFFICE_ID, 25)
  organizations.set(MOCK_OFFICE_ID, { type: 'ESCRITORIO', name: 'Escritório Exemplo' })
  organizations.set(MOCK_INSTITUTION_ID, {
    type: 'INSTITUICAO_PUBLICA',
    name: 'Instituição Exemplo',
  })
  organizations.set(MOCK_ADMIN_OFFICE_ID, { type: 'ESCRITORIO', name: 'Moraes & Lima' })
  organizations.set(MOCK_INVITING_OFFICE_ID, { type: 'ESCRITORIO', name: 'Silva Advogados' })
  extraMembers.set(MOCK_ADMIN_OFFICE_ID, [
    {
      userId: '00000000-0000-4000-8000-0000000000b1',
      fullName: 'Carla Lima',
      email: 'carla.lima@veridt.test',
      role: 'ADMINISTRADOR',
      joinedAt: '2026-10-02T13:00:00Z',
    },
    {
      userId: '00000000-0000-4000-8000-0000000000b2',
      fullName: 'Bruno Santos',
      email: 'bruno.santos@veridt.test',
      role: 'REGISTRADOR',
      joinedAt: '2026-10-20T15:30:00Z',
    },
    {
      userId: '00000000-0000-4000-8000-0000000000b3',
      fullName: 'Ana Souza',
      email: 'ana.souza@veridt.test',
      role: 'CONSULTA',
      joinedAt: '2026-11-08T11:00:00Z',
    },
  ])
  joinedAt.set(MOCK_ADMIN_OFFICE_ID, '2026-10-01T12:00:00Z')
  const now = Date.now()
  seedInvitation(MOCK_ADMIN_OFFICE_ID, 'diego.alves@veridt.test', 'REGISTRADOR', now - DAY_MS)
  // Vencido: só some com o reenvio ou a revogação.
  seedInvitation(MOCK_ADMIN_OFFICE_ID, 'paula.reis@veridt.test', 'CONSULTA', now - 9 * DAY_MS)
  seedInvitation(
    MOCK_INVITING_OFFICE_ID,
    DEMO_USER.email,
    'REGISTRADOR',
    now,
    MOCK_DEMO_INVITATION_TOKEN,
  )
  seedInvitation(
    MOCK_ADMIN_OFFICE_ID,
    MOCK_NEW_USER_INVITATION_EMAIL,
    'REGISTRADOR',
    now,
    MOCK_NEW_USER_INVITATION_TOKEN,
  )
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
        {
          id: MOCK_ADMIN_OFFICE_ID,
          type: 'ESCRITORIO',
          name: 'Moraes & Lima',
          role: 'ADMINISTRADOR',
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

const isExpired = (invitation: StoredInvitation) => Date.parse(invitation.expiresAt) < Date.now()

function toInvitation(stored: StoredInvitation): Invitation {
  const { organizationId: _o, token: _t, status: _s, ...invitation } = stored
  return { ...invitation, expired: isExpired(stored) }
}

/** Contas dos mocks que participam da organização (a lista de participações é por usuário). */
function accountMembers(organizationId: string): Member[] {
  return [...memberships.entries()].flatMap(([userId, list]) => {
    const membership = list.find((m) => m.id === organizationId)
    const user = getMockUserById(userId)
    if (!membership || !user) return []
    return [
      {
        userId,
        fullName: user.fullName,
        email: user.email,
        role: membership.role,
        joinedAt: joinedAt.get(organizationId) ?? user.createdAt,
      },
    ]
  })
}

const membersOf = (organizationId: string) => [
  ...accountMembers(organizationId),
  ...(extraMembers.get(organizationId) ?? []),
]

/** Escrita de administrador na organização ativa, que não pode ser a pessoal. */
function authorizeManagement(request: Request) {
  const auth = authorize(request, 'GERIR_ORGANIZACAO')
  if (auth instanceof Response) return auth
  if (!organizations.has(auth.organizationId)) {
    return problem(
      422,
      'ORGANIZACAO_PESSOAL',
      'A organização pessoal não tem membros nem convites.',
    )
  }
  return auth
}

/** Muda o papel ou remove; `null` remove. O último administrador fica. */
function updateMember(organizationId: string, userId: string, role: Role | null) {
  const members = membersOf(organizationId)
  const target = members.find((m) => m.userId === userId)
  if (!target) return problem(404, 'MEMBRO_NAO_ENCONTRADO', 'Membro não encontrado.')
  const admins = members.filter((m) => m.role === 'ADMINISTRADOR')
  if (target.role === 'ADMINISTRADOR' && role !== 'ADMINISTRADOR' && admins.length === 1) {
    return problem(
      409,
      'ULTIMO_ADMINISTRADOR',
      'A organização precisa de pelo menos um administrador.',
    )
  }
  const extras = extraMembers.get(organizationId) ?? []
  const extraIndex = extras.findIndex((m) => m.userId === userId)
  if (extraIndex >= 0) {
    if (role) extras[extraIndex] = { ...extras[extraIndex]!, role }
    else extras.splice(extraIndex, 1)
  } else {
    const list = memberships.get(userId) ?? []
    const index = list.findIndex((m) => m.id === organizationId)
    if (role) list[index] = { ...list[index]!, role }
    else list.splice(index, 1)
    if (!role && selected.get(userId) === organizationId) selected.delete(userId)
    // Como o backend: o papel fica na sessão, então ela é encerrada.
    endMockSession(userId)
  }
  return role ? { ...target, role } : null
}

function addMembership(userId: string, organizationId: string, role: Role) {
  const stored = organizations.get(organizationId)!
  const list = memberships.get(userId) ?? []
  list.push({ id: organizationId, type: stored.type, name: stored.name, role })
  memberships.set(userId, list)
}

/** Convite pendente e válido pelo token, ou a resposta 422. */
function findValidInvitation(token: string | undefined) {
  const invitation = invitations.find((i) => i.token === token)
  if (!invitation || invitation.status !== 'PENDENTE' || isExpired(invitation)) {
    return problem(422, 'CONVITE_INVALIDO', 'Convite inválido, vencido ou já usado.')
  }
  return invitation
}

function logInvitationLink(invitation: StoredInvitation) {
  if (import.meta.env.DEV && import.meta.env.MODE !== 'test') {
    console.info(`[mocks] Convite para ${invitation.email}: /convite?token=${invitation.token}`)
  }
}

/** Testes: token de um convite pendente da organização para o e-mail. */
export function mockInvitationToken(organizationId: string, email: string) {
  return invitations.find(
    (i) => i.organizationId === organizationId && i.email === email && i.status === 'PENDENTE',
  )?.token
}

/** Testes: quebra a cadeia de auditoria de uma organização. */
export function breakMockAuditChain(organizationId: string, seq: number, reason: string) {
  brokenAudit.set(organizationId, { seq, reason })
}

/** Eventos de exemplo, no formato da exportação do backend (um JSON por linha). */
function auditNdjson(organizationId: string) {
  const events = [
    { seq: 1, operacao: 'CRIACAO_ORGANIZACAO', resultado: 'SUCESSO' },
    { seq: 2, operacao: 'CONVITE_ENVIADO', resultado: 'SUCESSO' },
    { seq: 3, operacao: 'VERIFICACAO_AUDITORIA', resultado: 'SUCESSO' },
  ]
  return events
    .map((event) =>
      JSON.stringify({
        ...event,
        organizacaoId: organizationId,
        ocorridoEm: new Date(Date.UTC(2026, 10, event.seq)).toISOString(),
      }),
    )
    .join('\n')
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

  http.post('*/api/organizations', async ({ request }) => {
    await delay()
    const user = getSessionUser()
    if (!user) return unauthenticated()
    const body = (await request.json()) as { name?: string; type?: string }
    if (body.type !== 'ESCRITORIO') {
      return problem(422, 'TIPO_DE_ORGANIZACAO_INVALIDO', 'Só é possível criar escritórios.')
    }
    const name = body.name?.trim() ?? ''
    if (!name) {
      return problem(400, 'DADOS_INVALIDOS', 'Dados inválidos.', [
        { field: 'name', message: 'não deve estar em branco' },
      ])
    }
    const id = `00000000-0000-4000-a000-0000000001${String(nextOrganization++).padStart(2, '0')}`
    organizations.set(id, { type: 'ESCRITORIO', name })
    membershipsOf(user)
    addMembership(user.id, id, 'ADMINISTRADOR')
    joinedAt.set(id, new Date().toISOString())
    return HttpResponse.json(
      { id, type: 'ESCRITORIO', name, role: 'ADMINISTRADOR', active: false },
      { status: 201 },
    )
  }),

  http.get('*/api/organizations/active/members', ({ request }) => {
    const auth = authorize(request, 'GERIR_ORGANIZACAO')
    if (auth instanceof Response) return auth
    return HttpResponse.json(membersOf(auth.organizationId))
  }),

  http.put('*/api/organizations/active/members/:userId/role', async ({ request, params }) => {
    await delay()
    const auth = authorizeManagement(request)
    if (auth instanceof Response) return auth
    const { role } = (await request.json()) as { role: Role }
    const result = updateMember(auth.organizationId, String(params.userId), role)
    return result instanceof Response ? result : HttpResponse.json(result)
  }),

  http.delete('*/api/organizations/active/members/:userId', async ({ request, params }) => {
    await delay()
    const auth = authorizeManagement(request)
    if (auth instanceof Response) return auth
    const result = updateMember(auth.organizationId, String(params.userId), null)
    return result instanceof Response ? result : new HttpResponse(null, { status: 204 })
  }),

  http.get('*/api/organizations/active/invitations', ({ request }) => {
    const auth = authorize(request, 'GERIR_ORGANIZACAO')
    if (auth instanceof Response) return auth
    return HttpResponse.json(
      invitations
        .filter((i) => i.organizationId === auth.organizationId && i.status === 'PENDENTE')
        .map(toInvitation),
    )
  }),

  http.post('*/api/organizations/active/invitations', async ({ request }) => {
    await delay()
    const auth = authorizeManagement(request)
    if (auth instanceof Response) return auth
    const body = (await request.json()) as { email: string; role: Role }
    const email = body.email.trim().toLowerCase()
    if (membersOf(auth.organizationId).some((m) => m.email === email)) {
      return problem(409, 'JA_E_MEMBRO', 'Este e-mail já é membro da organização.')
    }
    for (const old of invitations) {
      if (
        old.organizationId === auth.organizationId &&
        old.email === email &&
        old.status === 'PENDENTE'
      ) {
        old.status = 'REVOGADO'
      }
    }
    const invitation = seedInvitation(auth.organizationId, email, body.role, Date.now())
    logInvitationLink(invitation)
    return HttpResponse.json(toInvitation(invitation), { status: 201 })
  }),

  http.post('*/api/organizations/active/invitations/:id/resend', async ({ request, params }) => {
    await delay()
    const auth = authorizeManagement(request)
    if (auth instanceof Response) return auth
    const old = invitations.find(
      (i) =>
        i.id === params.id && i.organizationId === auth.organizationId && i.status === 'PENDENTE',
    )
    if (!old) return problem(404, 'CONVITE_NAO_ENCONTRADO', 'Convite não encontrado.')
    old.status = 'REVOGADO'
    const invitation = seedInvitation(auth.organizationId, old.email, old.role, Date.now())
    logInvitationLink(invitation)
    return HttpResponse.json(toInvitation(invitation), { status: 201 })
  }),

  http.delete('*/api/organizations/active/invitations/:id', async ({ request, params }) => {
    await delay()
    const auth = authorizeManagement(request)
    if (auth instanceof Response) return auth
    const invitation = invitations.find(
      (i) =>
        i.id === params.id && i.organizationId === auth.organizationId && i.status === 'PENDENTE',
    )
    if (!invitation) return problem(404, 'CONVITE_NAO_ENCONTRADO', 'Convite não encontrado.')
    invitation.status = 'REVOGADO'
    return new HttpResponse(null, { status: 204 })
  }),

  http.post('*/api/invitations/accept', async ({ request }) => {
    await delay()
    const user = getSessionUser()
    if (!user) return unauthenticated()
    const { token } = (await request.json()) as { token?: string }
    const invitation = findValidInvitation(token)
    if (invitation instanceof Response) return invitation
    if (invitation.email !== user.email) {
      return problem(422, 'CONVITE_DE_OUTRO_EMAIL', 'Este convite foi enviado para outro e-mail.')
    }
    invitation.status = 'ACEITO'
    membershipsOf(user)
    if (!membersOf(invitation.organizationId).some((m) => m.userId === user.id)) {
      addMembership(user.id, invitation.organizationId, invitation.role)
      joinedAt.set(invitation.organizationId, new Date().toISOString())
    }
    return HttpResponse.json({ organizationId: invitation.organizationId })
  }),

  http.post('*/api/auth/register/invitation', async ({ request }) => {
    await delay()
    const { token, ...body } = (await request.json()) as Omit<RegisterRequest, 'email'> & {
      token?: string
    }
    const invitation = findValidInvitation(token)
    if (invitation instanceof Response) return invitation
    const created = createMockUser({ ...body, email: invitation.email }, true)
    if (created instanceof Response) return created
    invitation.status = 'ACEITO'
    membershipsOf(created)
    addMembership(created.id, invitation.organizationId, invitation.role)
    const user = getMockUserById(created.id)
    return HttpResponse.json(user, { status: 201 })
  }),

  http.get('*/api/organizations/active/audit/verification', async ({ request }) => {
    await delay()
    const auth = authorize(request, 'GERIR_ORGANIZACAO')
    if (auth instanceof Response) return auth
    const broken = brokenAudit.get(auth.organizationId)
    return HttpResponse.json(
      broken ? { valid: false, ...broken } : { valid: true, seq: null, reason: null },
    )
  }),

  http.get('*/api/organizations/active/audit/export', async ({ request }) => {
    await delay()
    const auth = authorize(request, 'GERIR_ORGANIZACAO')
    if (auth instanceof Response) return auth
    return new HttpResponse(auditNdjson(auth.organizationId), {
      headers: {
        'Content-Type': 'application/x-ndjson',
        'Content-Disposition': `attachment; filename="auditoria-${auth.organizationId}.ndjson"`,
      },
    })
  }),
]
