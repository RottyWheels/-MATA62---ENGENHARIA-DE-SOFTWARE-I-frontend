import { CircleAlertIcon, UserMinusIcon } from 'lucide-react'
import { useQueryClient } from '@tanstack/react-query'
import { useState } from 'react'
import { useNavigate } from 'react-router'
import { toast } from 'sonner'

import { refreshCsrf, useMe } from '@/features/auth'
import { setDisplayedOrganizationId } from '@/shared/api/active-organization'
import { getErrorMessage, getProblemDetail } from '@/shared/api/problem-detail'
import { Alert, AlertDescription, AlertTitle } from '@/shared/components/ui/alert'
import { Button } from '@/shared/components/ui/button'
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from '@/shared/components/ui/card'
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/shared/components/ui/select'
import { Skeleton } from '@/shared/components/ui/skeleton'
import { formatDate } from '@/shared/lib/format'

import { LAST_ADMIN, useChangeMemberRole, useMembers, useRemoveMember } from '../api/management'
import type { Member, Role } from '../api/types'
import { ROLE_LABEL, ROLES } from '../lib/labels'
import { ConfirmDialog } from './ConfirmDialog'

type PendingAction =
  { kind: 'role'; member: Member; role: Role } | { kind: 'remove'; member: Member }

const LAST_ADMIN_MESSAGE =
  'A organização precisa de pelo menos um administrador. Promova outro membro antes.'

function sessionNotice(member: Member, isSelf: boolean) {
  return isSelf
    ? 'Sua sessão será encerrada e você precisará entrar de novo.'
    : `As sessões de ${member.fullName} serão encerradas: a pessoa precisará entrar de novo.`
}

/** Membros da organização ativa: papel (com confirmação, porque encerra as sessões) e remoção. */
export function MembersSection() {
  const members = useMembers()
  const { data: me } = useMe()
  const changeRole = useChangeMemberRole()
  const remove = useRemoveMember()
  const [pending, setPending] = useState<PendingAction | null>(null)
  const queryClient = useQueryClient()
  const navigate = useNavigate()

  /** O backend encerrou a própria sessão: sai já, em vez de esperar o próximo 401. */
  const endOwnSession = async (description: string) => {
    queryClient.clear()
    setDisplayedOrganizationId(undefined)
    toast.info('Sua sessão foi encerrada', { description })
    await refreshCsrf()
    await navigate('/login', { replace: true })
  }

  const confirm = () => {
    if (!pending) return
    const { member } = pending
    const isOwn = member.userId === me?.id
    const onError = (error: unknown) => {
      setPending(null)
      toast.error(
        pending.kind === 'role' ? 'Não foi possível mudar o papel' : 'Não foi possível remover',
        {
          description:
            getProblemDetail(error)?.code === LAST_ADMIN
              ? LAST_ADMIN_MESSAGE
              : getErrorMessage(error),
        },
      )
    }
    if (pending.kind === 'role') {
      changeRole.mutate(
        { userId: member.userId, role: pending.role },
        {
          onSuccess: (updated) => {
            setPending(null)
            if (isOwn) {
              void endOwnSession(
                `Agora você é ${ROLE_LABEL[updated.role]}. Entre de novo para continuar.`,
              )
              return
            }
            toast.success('Papel alterado', {
              description: `${updated.fullName} agora é ${ROLE_LABEL[updated.role]}.`,
            })
          },
          onError,
        },
      )
    } else {
      remove.mutate(member.userId, {
        onSuccess: () => {
          setPending(null)
          if (isOwn) {
            void endOwnSession('Você saiu da organização. Entre de novo para continuar.')
            return
          }
          toast.success('Membro removido', {
            description: `${member.fullName} saiu da organização.`,
          })
        },
        onError,
      })
    }
  }

  const isSelf = pending?.member.userId === me?.id

  return (
    <Card>
      <CardHeader>
        <CardTitle>
          <h2>Membros</h2>
        </CardTitle>
        <CardDescription>
          Mudar o papel ou remover alguém encerra as sessões da pessoa, porque o papel fica guardado
          na sessão.
        </CardDescription>
      </CardHeader>
      <CardContent>
        {members.isPending ? (
          <div className="space-y-3" aria-label="Carregando membros">
            <Skeleton className="h-12 w-full" />
            <Skeleton className="h-12 w-full" />
          </div>
        ) : members.isError ? (
          <Alert variant="destructive">
            <CircleAlertIcon />
            <AlertTitle>Não foi possível carregar os membros</AlertTitle>
            <AlertDescription>
              <Button variant="outline" size="sm" onClick={() => void members.refetch()}>
                Tentar novamente
              </Button>
            </AlertDescription>
          </Alert>
        ) : (
          <ul className="divide-y" aria-label="Membros">
            {members.data.map((member) => {
              const self = member.userId === me?.id
              return (
                <li
                  key={member.userId}
                  className="flex flex-wrap items-center gap-x-4 gap-y-2 py-3 first:pt-0 last:pb-0"
                >
                  <div className="min-w-0 flex-1 basis-48">
                    <p className="truncate font-medium">
                      {member.fullName}
                      {self && <span className="font-normal text-muted-foreground"> (você)</span>}
                    </p>
                    <p className="truncate text-sm text-muted-foreground">{member.email}</p>
                    <p className="text-xs text-muted-foreground">
                      Entrou em {formatDate(member.joinedAt)}
                    </p>
                  </div>
                  <Select
                    value={member.role}
                    onValueChange={(role) =>
                      role !== member.role &&
                      setPending({ kind: 'role', member, role: role as Role })
                    }
                  >
                    <SelectTrigger className="w-40" aria-label={`Papel de ${member.fullName}`}>
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      {ROLES.map((role) => (
                        <SelectItem key={role} value={role}>
                          {ROLE_LABEL[role]}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                  <Button
                    variant="ghost"
                    size="sm"
                    onClick={() => setPending({ kind: 'remove', member })}
                    aria-label={`Remover ${member.fullName}`}
                  >
                    <UserMinusIcon aria-hidden />
                    Remover
                  </Button>
                </li>
              )
            })}
          </ul>
        )}
      </CardContent>

      <ConfirmDialog
        open={pending?.kind === 'role'}
        onOpenChange={(open) => !open && setPending(null)}
        title="Mudar o papel?"
        description={
          pending?.kind === 'role' && (
            <>
              {pending.member.fullName} passará de {ROLE_LABEL[pending.member.role]} para{' '}
              {ROLE_LABEL[pending.role]}. {sessionNotice(pending.member, isSelf)}
            </>
          )
        }
        confirmLabel="Mudar papel"
        pendingLabel="Mudando…"
        pending={changeRole.isPending}
        onConfirm={confirm}
      />
      <ConfirmDialog
        open={pending?.kind === 'remove'}
        onOpenChange={(open) => !open && setPending(null)}
        title={isSelf ? 'Sair da organização?' : 'Remover membro?'}
        description={
          pending?.kind === 'remove' && (
            <>
              {isSelf
                ? 'Você perderá o acesso aos registros e créditos desta organização.'
                : `${pending.member.fullName} perderá o acesso aos registros e créditos desta organização.`}{' '}
              {sessionNotice(pending.member, isSelf)}
            </>
          )
        }
        confirmLabel={isSelf ? 'Sair' : 'Remover'}
        pendingLabel="Removendo…"
        pending={remove.isPending}
        destructive
        onConfirm={confirm}
      />
    </Card>
  )
}
