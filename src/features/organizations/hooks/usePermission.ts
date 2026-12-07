import { useActiveOrganization } from '../api/organizations'
import { roleAllows, type Permission } from '../lib/permissions'

/** Se o papel na organização ativa tem a permissão; `false` enquanto carrega. */
export function usePermission(permission: Permission) {
  return roleAllows(useActiveOrganization()?.role, permission)
}
