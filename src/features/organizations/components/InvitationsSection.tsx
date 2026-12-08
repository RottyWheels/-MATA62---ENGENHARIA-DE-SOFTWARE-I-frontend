import { CircleAlertIcon, MailPlusIcon, RotateCwIcon, XIcon } from 'lucide-react'
import { useState } from 'react'
import { toast } from 'sonner'

import { getErrorMessage } from '@/shared/api/problem-detail'
import { Alert, AlertDescription, AlertTitle } from '@/shared/components/ui/alert'
import { Button } from '@/shared/components/ui/button'
import {
  Card,
  CardAction,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from '@/shared/components/ui/card'
import { Skeleton } from '@/shared/components/ui/skeleton'
import { formatDate } from '@/shared/lib/format'

import { useInvitations, useResendInvitation, useRevokeInvitation } from '../api/management'
import type { Invitation } from '../api/types'
import { ROLE_LABEL } from '../lib/labels'
import { ConfirmDialog } from './ConfirmDialog'
import { InviteDialog } from './InviteDialog'

/** Convites pendentes: convidar, reenviar (novo prazo) e revogar. */
export function InvitationsSection() {
  const invitations = useInvitations()
  const resend = useResendInvitation()
  const revoke = useRevokeInvitation()
  const [inviting, setInviting] = useState(false)
  const [revoking, setRevoking] = useState<Invitation | null>(null)

  const resendInvitation = (invitation: Invitation) =>
    resend.mutate(invitation.id, {
      onSuccess: (sent) =>
        toast.success('Convite reenviado', {
          description: `${sent.email} recebeu um link novo, válido até ${formatDate(sent.expiresAt)}.`,
        }),
      onError: (error) =>
        toast.error('Não foi possível reenviar', { description: getErrorMessage(error) }),
    })

  const confirmRevoke = () => {
    if (!revoking) return
    revoke.mutate(revoking.id, {
      onSuccess: () => {
        toast.success('Convite revogado', {
          description: `O link enviado para ${revoking.email} não vale mais.`,
        })
        setRevoking(null)
      },
      onError: (error) => {
        setRevoking(null)
        toast.error('Não foi possível revogar', { description: getErrorMessage(error) })
      },
    })
  }

  return (
    <Card>
      <CardHeader>
        <CardTitle>
          <h2>Convites pendentes</h2>
        </CardTitle>
        <CardDescription>
          O link do convite vale 7 dias e só pode ser usado uma vez.
        </CardDescription>
        <CardAction>
          <Button onClick={() => setInviting(true)}>
            <MailPlusIcon aria-hidden />
            Convidar
          </Button>
        </CardAction>
      </CardHeader>
      <CardContent>
        {invitations.isPending ? (
          <Skeleton className="h-12 w-full" aria-label="Carregando convites" />
        ) : invitations.isError ? (
          <Alert variant="destructive">
            <CircleAlertIcon />
            <AlertTitle>Não foi possível carregar os convites</AlertTitle>
            <AlertDescription>
              <Button variant="outline" size="sm" onClick={() => void invitations.refetch()}>
                Tentar novamente
              </Button>
            </AlertDescription>
          </Alert>
        ) : invitations.data.length === 0 ? (
          <p className="text-sm text-muted-foreground">Nenhum convite pendente.</p>
        ) : (
          <ul className="divide-y" aria-label="Convites pendentes">
            {invitations.data.map((invitation) => (
              <li
                key={invitation.id}
                className="flex flex-wrap items-center gap-x-4 gap-y-2 py-3 first:pt-0 last:pb-0"
              >
                <div className="min-w-0 flex-1 basis-48">
                  <p className="truncate font-medium">{invitation.email}</p>
                  <p className="text-sm text-muted-foreground">
                    {ROLE_LABEL[invitation.role] ?? invitation.role} · enviado em{' '}
                    {formatDate(invitation.createdAt)}
                  </p>
                  {invitation.expired ? (
                    <p className="text-xs font-medium text-destructive">
                      Vencido em {formatDate(invitation.expiresAt)}: reenvie para dar novo prazo.
                    </p>
                  ) : (
                    <p className="text-xs text-muted-foreground">
                      Vale até {formatDate(invitation.expiresAt)}
                    </p>
                  )}
                </div>
                <div className="flex gap-1">
                  <Button
                    variant="outline"
                    size="sm"
                    onClick={() => resendInvitation(invitation)}
                    disabled={resend.isPending && resend.variables === invitation.id}
                    aria-label={`Reenviar convite para ${invitation.email}`}
                  >
                    <RotateCwIcon aria-hidden />
                    Reenviar
                  </Button>
                  <Button
                    variant="ghost"
                    size="sm"
                    onClick={() => setRevoking(invitation)}
                    aria-label={`Revogar convite para ${invitation.email}`}
                  >
                    <XIcon aria-hidden />
                    Revogar
                  </Button>
                </div>
              </li>
            ))}
          </ul>
        )}
      </CardContent>

      <InviteDialog open={inviting} onOpenChange={setInviting} />
      <ConfirmDialog
        open={revoking !== null}
        onOpenChange={(open) => !open && setRevoking(null)}
        title="Revogar convite?"
        description={revoking && `O link enviado para ${revoking.email} deixará de funcionar.`}
        confirmLabel="Revogar"
        pendingLabel="Revogando…"
        pending={revoke.isPending}
        destructive
        onConfirm={confirmRevoke}
      />
    </Card>
  )
}
