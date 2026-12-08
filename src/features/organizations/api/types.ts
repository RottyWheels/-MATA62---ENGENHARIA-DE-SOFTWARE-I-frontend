export type OrganizationType = 'PESSOAL' | 'ESCRITORIO' | 'INSTITUICAO_PUBLICA'

export type Role = 'ADMINISTRADOR' | 'REGISTRADOR' | 'CONSULTA'

/** `OrganizationSummaryResponse` do backend. */
export type Organization = {
  id: string
  type: OrganizationType
  /** `null` na organização pessoal. */
  name: string | null
  role: Role
  /** A organização ativa da sessão. */
  active: boolean
}

/** `MemberResponse`: membro da organização ativa, visto pelo administrador. */
export type Member = {
  userId: string
  fullName: string
  email: string
  role: Role
  joinedAt: string
}

/** `InvitationResponse`: convite pendente. `expired` precisa ser reenviado. */
export type Invitation = {
  id: string
  email: string
  role: Role
  createdAt: string
  expiresAt: string
  expired: boolean
}

export type InviteRequest = { email: string; role: Role }

/** Só `ESCRITORIO`: outro tipo responde 422 `TIPO_DE_ORGANIZACAO_INVALIDO`. */
export type CreateOrganizationRequest = { name: string; type: 'ESCRITORIO' }

/** A organização do convite entra na lista, sem virar a ativa. */
export type AcceptedInvitation = { organizationId: string }

/** `AuditVerificationResponse`: íntegra (`valid`) ou o primeiro elo quebrado (`seq` e `reason`). */
export type AuditVerification = {
  valid: boolean
  seq: number | null
  reason: string | null
}
