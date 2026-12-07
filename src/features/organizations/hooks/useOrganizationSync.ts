import { useQueryClient } from '@tanstack/react-query'
import { useCallback, useEffect } from 'react'
import { toast } from 'sonner'

import {
  getDisplayedOrganizationId,
  setStaleOrganizationHandler,
} from '@/shared/api/active-organization'

import { getOrganizationsQueryKey } from '../api/organizations'
import { subscribeOrganizationChange } from '../lib/tab-sync'

/**
 * Mantém a organização na tela igual à da sessão: ouve as outras abas e os erros do
 * backend que indicam uma tela desatualizada. Montado uma vez, no layout autenticado.
 */
export function useOrganizationSync() {
  const queryClient = useQueryClient()

  const reload = useCallback(
    async (warning?: string) => {
      const before = getDisplayedOrganizationId()
      await queryClient.refetchQueries({ queryKey: getOrganizationsQueryKey() })
      if (warning && before !== getDisplayedOrganizationId()) {
        toast.warning(warning, {
          id: 'organizacao-alterada',
          description: 'A tela foi atualizada. Confira antes de continuar.',
        })
      }
    },
    [queryClient],
  )

  useEffect(
    () => subscribeOrganizationChange(() => void reload('Organização alterada em outra aba')),
    [reload],
  )

  useEffect(() => {
    setStaleOrganizationHandler(
      (reason) => void reload(reason === 'changed' ? 'A organização ativa mudou' : undefined),
    )
    return () => setStaleOrganizationHandler(undefined)
  }, [reload])
}
