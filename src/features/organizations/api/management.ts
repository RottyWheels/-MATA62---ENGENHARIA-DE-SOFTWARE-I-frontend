import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'

import { customInstance, http } from '@/shared/api/http'
import { filenameFromDisposition } from '@/shared/lib/download'

import { getOrganizationsQueryKey, type OrganizationsError } from './organizations'
import type {
  AcceptedInvitation,
  AuditVerification,
  CreateOrganizationRequest,
  Invitation,
  InviteRequest,
  Member,
  Organization,
  Role,
} from './types'

// Membros, convites e criação de escritório. Escrito à mão no formato do orval.
// As escritas em `/active/*` levam `X-Organizacao-Id` (interceptor em shared/api/http.ts).

export const MANAGEMENT_ENDPOINTS = {
  create: '/api/organizations',
  members: '/api/organizations/active/members',
  memberRole: (userId: string) => `/api/organizations/active/members/${userId}/role`,
  member: (userId: string) => `/api/organizations/active/members/${userId}`,
  invitations: '/api/organizations/active/invitations',
  resendInvitation: (id: string) => `/api/organizations/active/invitations/${id}/resend`,
  invitation: (id: string) => `/api/organizations/active/invitations/${id}`,
  accept: '/api/invitations/accept',
  auditVerification: '/api/organizations/active/audit/verification',
  auditExport: '/api/organizations/active/audit/export',
} as const

/** Códigos de erro tratados pelas telas. */
export const LAST_ADMIN = 'ULTIMO_ADMINISTRADOR'
export const ALREADY_MEMBER = 'JA_E_MEMBRO'
export const INVALID_INVITATION = 'CONVITE_INVALIDO'
export const INVITATION_FOR_OTHER_EMAIL = 'CONVITE_DE_OUTRO_EMAIL'
export const ORGANIZATION_CREATION_UNAVAILABLE = 'CRIACAO_DE_ORGANIZACAO_INDISPONIVEL'

export const getMembers = (signal?: AbortSignal) =>
  customInstance<Member[]>({ url: MANAGEMENT_ENDPOINTS.members, method: 'GET', signal })

export const putMemberRole = ({ userId, role }: { userId: string; role: Role }) =>
  customInstance<Member>({
    url: MANAGEMENT_ENDPOINTS.memberRole(userId),
    method: 'PUT',
    data: { role },
  })

export const deleteMember = (userId: string) =>
  customInstance<void>({ url: MANAGEMENT_ENDPOINTS.member(userId), method: 'DELETE' })

export const getInvitations = (signal?: AbortSignal) =>
  customInstance<Invitation[]>({ url: MANAGEMENT_ENDPOINTS.invitations, method: 'GET', signal })

export const postInvitation = (body: InviteRequest) =>
  customInstance<Invitation>({ url: MANAGEMENT_ENDPOINTS.invitations, method: 'POST', data: body })

export const postResendInvitation = (id: string) =>
  customInstance<Invitation>({ url: MANAGEMENT_ENDPOINTS.resendInvitation(id), method: 'POST' })

export const deleteInvitation = (id: string) =>
  customInstance<void>({ url: MANAGEMENT_ENDPOINTS.invitation(id), method: 'DELETE' })

export const postOrganization = (body: CreateOrganizationRequest) =>
  customInstance<Organization>({ url: MANAGEMENT_ENDPOINTS.create, method: 'POST', data: body })

export const postAcceptInvitation = (token: string) =>
  customInstance<AcceptedInvitation>({
    url: MANAGEMENT_ENDPOINTS.accept,
    method: 'POST',
    data: { token },
  })

export const getMembersQueryKey = () => ['organization-members'] as const
export const getInvitationsQueryKey = () => ['organization-invitations'] as const

export function useMembers() {
  return useQuery<Member[], OrganizationsError>({
    queryKey: getMembersQueryKey(),
    queryFn: ({ signal }) => getMembers(signal),
  })
}

export function useChangeMemberRole() {
  const queryClient = useQueryClient()
  return useMutation<Member, OrganizationsError, { userId: string; role: Role }>({
    mutationFn: putMemberRole,
    onSuccess: (member) => {
      queryClient.setQueryData<Member[]>(getMembersQueryKey(), (list) =>
        list?.map((m) => (m.userId === member.userId ? member : m)),
      )
    },
  })
}

export function useRemoveMember() {
  const queryClient = useQueryClient()
  return useMutation<void, OrganizationsError, string>({
    mutationFn: deleteMember,
    onSuccess: (_, userId) => {
      queryClient.setQueryData<Member[]>(getMembersQueryKey(), (list) =>
        list?.filter((m) => m.userId !== userId),
      )
    },
  })
}

export function useInvitations() {
  return useQuery<Invitation[], OrganizationsError>({
    queryKey: getInvitationsQueryKey(),
    queryFn: ({ signal }) => getInvitations(signal),
  })
}

/** Convidar, reenviar e revogar mexem na lista inteira (um convite novo revoga o anterior). */
function useInvitationMutation<T, V>(mutationFn: (variables: V) => Promise<T>) {
  const queryClient = useQueryClient()
  return useMutation<T, OrganizationsError, V>({
    mutationFn,
    onSuccess: () => queryClient.invalidateQueries({ queryKey: getInvitationsQueryKey() }),
  })
}

export const useInvite = () => useInvitationMutation(postInvitation)
export const useResendInvitation = () => useInvitationMutation(postResendInvitation)
export const useRevokeInvitation = () => useInvitationMutation(deleteInvitation)

/** O escritório criado entra na lista; quem chama decide se passa a mostrá-lo. */
export function useCreateOrganization() {
  const queryClient = useQueryClient()
  return useMutation<Organization, OrganizationsError, CreateOrganizationRequest>({
    mutationFn: postOrganization,
    onSuccess: () => queryClient.invalidateQueries({ queryKey: getOrganizationsQueryKey() }),
  })
}

export function useAcceptInvitation() {
  const queryClient = useQueryClient()
  return useMutation<AcceptedInvitation, OrganizationsError, string>({
    mutationFn: postAcceptInvitation,
    onSuccess: () => queryClient.invalidateQueries({ queryKey: getOrganizationsQueryKey() }),
  })
}

/** Verifica a cadeia de hashes da auditoria da organização ativa (e registra a verificação). */
export const getAuditVerification = () =>
  customInstance<AuditVerification>({ url: MANAGEMENT_ENDPOINTS.auditVerification, method: 'GET' })

/** Auditoria da organização ativa em NDJSON (um evento por linha), sem IP nem user-agent. */
export async function getAuditExport() {
  const response = await http.get<Blob>(MANAGEMENT_ENDPOINTS.auditExport.replace(/^\/api/, ''), {
    responseType: 'blob',
  })
  const header = response.headers['content-disposition'] as string | undefined
  return { blob: response.data, filename: filenameFromDisposition(header) ?? 'auditoria.ndjson' }
}

/** Uma ação, não um dado em cache: cada verificação entra na própria auditoria. */
export function useVerifyAudit() {
  return useMutation<AuditVerification, OrganizationsError, void>({
    mutationFn: getAuditVerification,
  })
}

export function useExportAudit() {
  return useMutation<Awaited<ReturnType<typeof getAuditExport>>, OrganizationsError, void>({
    mutationFn: getAuditExport,
  })
}
