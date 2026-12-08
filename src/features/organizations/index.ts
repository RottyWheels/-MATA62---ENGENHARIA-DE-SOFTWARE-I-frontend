// API pública da feature de organizações (módulo `organization` do backend).

export {
  getOrganizationsQueryKey,
  ORGANIZATIONS_ENDPOINTS,
  useActiveOrganization,
  useOrganizations,
} from './api/organizations'
export {
  INVALID_INVITATION,
  INVITATION_FOR_OTHER_EMAIL,
  MANAGEMENT_ENDPOINTS,
  useAcceptInvitation,
} from './api/management'
export type { Invitation, Member, Organization, OrganizationType, Role } from './api/types'
export { OrganizationSwitcher } from './components/OrganizationSwitcher'
export { RequirePermission } from './components/RequirePermission'
export { useOrganizationSync } from './hooks/useOrganizationSync'
export { usePermission } from './hooks/usePermission'
export { ROLE_PERMISSIONS, type Permission } from './lib/permissions'
export { TAB_SYNC_CHANNEL } from './lib/tab-sync'
