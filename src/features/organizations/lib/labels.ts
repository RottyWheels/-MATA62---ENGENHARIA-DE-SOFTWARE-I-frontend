import type { Organization, OrganizationType, Role } from '../api/types'

export const ORGANIZATION_TYPE_LABEL: Record<OrganizationType, string> = {
  PESSOAL: 'Pessoal',
  ESCRITORIO: 'Escritório',
  INSTITUICAO_PUBLICA: 'Instituição pública',
}

export const ROLE_LABEL: Record<Role, string> = {
  ADMINISTRADOR: 'Administrador',
  REGISTRADOR: 'Registrador',
  CONSULTA: 'Consulta',
}

/** A organização pessoal vem sem nome. */
export const organizationName = (organization: Pick<Organization, 'name' | 'type'>) =>
  organization.type === 'PESSOAL' ? 'Pessoal' : (organization.name ?? 'Sem nome')

export const organizationDescription = ({ type, role }: Pick<Organization, 'type' | 'role'>) =>
  `${ORGANIZATION_TYPE_LABEL[type] ?? type} · ${ROLE_LABEL[role] ?? role}`
