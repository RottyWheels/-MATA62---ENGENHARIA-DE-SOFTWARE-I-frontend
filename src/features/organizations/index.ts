// API pública da feature de organizações (módulo `organization` do backend).

export {
  getOrganizationsQueryKey,
  ORGANIZATIONS_ENDPOINTS,
  useActiveOrganization,
  useOrganizations,
} from './api/organizations'
export type { Organization, OrganizationType, Role } from './api/types'
export { OrganizationSwitcher } from './components/OrganizationSwitcher'
export { RequirePermission } from './components/RequirePermission'
export { useOrganizationSync } from './hooks/useOrganizationSync'
export { usePermission } from './hooks/usePermission'
export { ROLE_PERMISSIONS, type Permission } from './lib/permissions'
export { TAB_SYNC_CHANNEL } from './lib/tab-sync'
