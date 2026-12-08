import { useMutation, useQuery, useQueryClient, type QueryClient } from '@tanstack/react-query'

import {
  getDisplayedOrganizationId,
  setDisplayedOrganizationId,
} from '@/shared/api/active-organization'
import { customInstance, type ErrorType } from '@/shared/api/http'
import type { ProblemDetail } from '@/shared/api/problem-detail'

import type { Organization } from './types'

// Escrito à mão no formato do orval (funções + query keys + hooks).

export const ORGANIZATIONS_ENDPOINTS = {
  list: '/api/organizations',
  active: '/api/organizations/active',
} as const

export type OrganizationsError = ErrorType<ProblemDetail>

export const getOrganizations = (signal?: AbortSignal) =>
  customInstance<Organization[]>({ url: ORGANIZATIONS_ENDPOINTS.list, method: 'GET', signal })

export const putActiveOrganization = (organizationId: string) =>
  customInstance<Organization>({
    url: ORGANIZATIONS_ENDPOINTS.active,
    method: 'PUT',
    data: { organizationId },
  })

export const getOrganizationsQueryKey = () => ['organizations'] as const

/**
 * Tudo no cache pertence à organização ativa, menos o usuário, a lista de organizações e o que
 * é da instalação (`installation`, como o modo dos créditos).
 */
const NOT_ORGANIZATION_DATA = new Set<unknown>(['me', 'organizations', 'installation'])
const isOrganizationData = ({ queryKey }: { queryKey: readonly unknown[] }) =>
  !NOT_ORGANIZATION_DATA.has(queryKey[0])

/**
 * Passa a mostrar outra organização: cancela o que está em andamento e zera o cache (só
 * invalidar deixaria os dados da anterior na tela enquanto recarrega).
 */
async function showOrganization(queryClient: QueryClient, id: string | undefined) {
  const previous = getDisplayedOrganizationId()
  if (!previous || previous === id) {
    setDisplayedOrganizationId(id)
    return
  }
  await queryClient.cancelQueries({ predicate: isOrganizationData })
  setDisplayedOrganizationId(id)
  void queryClient.resetQueries({ predicate: isOrganizationData })
}

export function useOrganizations() {
  const queryClient = useQueryClient()
  return useQuery<Organization[], OrganizationsError>({
    queryKey: getOrganizationsQueryKey(),
    queryFn: async ({ signal }) => {
      const list = await getOrganizations(signal)
      await showOrganization(queryClient, list.find((o) => o.active)?.id)
      return list
    },
    staleTime: 5 * 60_000,
  })
}

export function useActiveOrganization() {
  return useOrganizations().data?.find((o) => o.active)
}

export function useSelectOrganization() {
  const queryClient = useQueryClient()
  return useMutation<Organization, OrganizationsError, string>({
    mutationFn: putActiveOrganization,
    onSuccess: async (selected) => {
      await queryClient.cancelQueries({ queryKey: getOrganizationsQueryKey() })
      await showOrganization(queryClient, selected.id)
      queryClient.setQueryData<Organization[]>(getOrganizationsQueryKey(), (list) =>
        list?.map((o) => (o.id === selected.id ? selected : { ...o, active: false })),
      )
    },
  })
}
