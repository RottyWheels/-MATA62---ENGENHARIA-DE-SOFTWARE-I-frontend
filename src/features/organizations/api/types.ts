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
