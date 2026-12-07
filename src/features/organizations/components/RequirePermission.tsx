import { LockIcon } from 'lucide-react'
import { Outlet } from 'react-router'

import { Alert, AlertDescription, AlertTitle } from '@/shared/components/ui/alert'

import { useOrganizations } from '../api/organizations'
import { roleAllows, type Permission } from '../lib/permissions'

/** Rota de layout: só mostra as telas filhas a quem tem a permissão na organização ativa. */
export function RequirePermission({ permission }: { permission: Permission }) {
  const { data, isPending } = useOrganizations()
  if (isPending) return null
  if (roleAllows(data?.find((o) => o.active)?.role, permission)) return <Outlet />

  return (
    <Alert className="max-w-xl">
      <LockIcon />
      <AlertTitle>Sem permissão</AlertTitle>
      <AlertDescription>
        Seu papel na organização ativa não permite esta ação. Troque de organização ou fale com um
        administrador.
      </AlertDescription>
    </Alert>
  )
}
