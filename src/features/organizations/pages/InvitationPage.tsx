import { CircleAlertIcon, CircleCheckIcon, LoaderCircleIcon, MailIcon } from 'lucide-react'
import { useState } from 'react'
import { Link, useNavigate, useSearchParams } from 'react-router'
import { toast } from 'sonner'

import { AuthCard, authLinkClass, RegisterForm, useLogout, useMe } from '@/features/auth'
import { getErrorMessage, getProblemDetail } from '@/shared/api/problem-detail'
import { Alert, AlertDescription, AlertTitle } from '@/shared/components/ui/alert'
import { Button } from '@/shared/components/ui/button'

import {
  INVALID_INVITATION,
  INVITATION_FOR_OTHER_EMAIL,
  useAcceptInvitation,
} from '../api/management'
import { useSelectOrganization } from '../api/organizations'
import { publishOrganizationChange } from '../lib/tab-sync'

/**
 * Convite inválido, vencido, revogado ou usado (422) e token malformado (400 no campo `token`).
 * Outros 400 (CPF, senha…) são do formulário.
 */
function isInvalidInvitation(error: unknown) {
  const problem = getProblemDetail(error)
  return (
    problem?.code === INVALID_INVITATION ||
    (problem?.status === 400 && !!problem.errors?.some((e) => e.field === 'token'))
  )
}

function InvalidInvitation() {
  return (
    <AuthCard
      title="Convite inválido"
      footer={
        <p className="text-right">
          <Link to="/login" className={authLinkClass}>
            Ir para o login
          </Link>
        </p>
      }
    >
      <Alert variant="destructive">
        <CircleAlertIcon />
        <AlertTitle>Este link não vale mais</AlertTitle>
        <AlertDescription>
          O convite pode ter vencido (vale 7 dias), sido revogado ou já usado. Peça ao administrador
          da organização para reenviá-lo.
        </AlertDescription>
      </Alert>
    </AuthCard>
  )
}

/** Logado: aceita com a conta atual, que precisa ser a do e-mail convidado. */
function AcceptInvitation({ token, email }: { token: string; email: string }) {
  const navigate = useNavigate()
  const accept = useAcceptInvitation()
  const select = useSelectOrganization()
  const logout = useLogout()
  const [invalid, setInvalid] = useState(false)
  const otherEmail = getProblemDetail(accept.error)?.code === INVITATION_FOR_OTHER_EMAIL

  const onAccept = () =>
    accept.mutate(token, {
      onSuccess: async ({ organizationId }) => {
        toast.success('Convite aceito', { description: 'Você agora faz parte da organização.' })
        try {
          // O aceite não troca a organização ativa: passa a mostrar a do convite.
          const selected = await select.mutateAsync(organizationId)
          publishOrganizationChange(selected.id)
        } finally {
          await navigate('/registros', { replace: true })
        }
      },
      onError: (error) => {
        if (isInvalidInvitation(error)) setInvalid(true)
      },
    })

  const switchAccount = async () => {
    try {
      await logout.mutateAsync()
    } finally {
      await navigate(`/login?redirect=${encodeURIComponent(`/convite?token=${token}`)}`, {
        replace: true,
      })
    }
  }

  if (invalid) return <InvalidInvitation />

  return (
    <AuthCard
      title="Convite para uma organização"
      description="Você foi convidado para participar de uma organização no Veridt."
    >
      <div className="grid gap-4">
        {otherEmail ? (
          <Alert variant="destructive">
            <CircleAlertIcon />
            <AlertTitle>O convite é de outro e-mail</AlertTitle>
            <AlertDescription>
              Você entrou como {email}. Saia e entre com a conta do e-mail que recebeu o convite.
            </AlertDescription>
          </Alert>
        ) : (
          accept.isError && (
            <Alert variant="destructive">
              <CircleAlertIcon />
              <AlertTitle>Não foi possível aceitar o convite</AlertTitle>
              <AlertDescription>{getErrorMessage(accept.error)}</AlertDescription>
            </Alert>
          )
        )}
        <p className="text-sm text-muted-foreground">
          Você está conectado como <span className="font-medium text-foreground">{email}</span>.
        </p>
        {!otherEmail && (
          <Button onClick={onAccept} disabled={accept.isPending || accept.isSuccess}>
            {accept.isPending || accept.isSuccess ? 'Aceitando…' : 'Aceitar convite'}
          </Button>
        )}
        <Button variant="outline" onClick={() => void switchAccount()} disabled={logout.isPending}>
          Entrar com outra conta
        </Button>
      </div>
    </AuthCard>
  )
}

/** Sem sessão: entrar com a conta do e-mail convidado ou criar uma pelo link. */
function JoinByInvitation({ token }: { token: string }) {
  const [mode, setMode] = useState<'choose' | 'register' | 'done'>('choose')
  const [invalid, setInvalid] = useState(false)
  const loginLink = `/login?redirect=${encodeURIComponent(`/convite?token=${token}`)}`

  if (invalid) return <InvalidInvitation />

  if (mode === 'done') {
    return (
      <AuthCard title="Conta criada">
        <div className="grid gap-4">
          <Alert>
            <CircleCheckIcon />
            <AlertTitle>Você já faz parte da organização</AlertTitle>
            <AlertDescription>
              O e-mail do convite já está confirmado. Entre com ele e a senha que você criou.
            </AlertDescription>
          </Alert>
          <Button asChild>
            <Link to="/login">Entrar</Link>
          </Button>
        </div>
      </AuthCard>
    )
  }

  if (mode === 'register') {
    return (
      <AuthCard
        title="Criar conta pelo convite"
        description="A conta usa o e-mail que recebeu o convite, já confirmado."
        footer={
          <p className="text-right">
            <Link to={loginLink} className={authLinkClass}>
              Já tenho uma conta
            </Link>
          </p>
        }
      >
        <RegisterForm
          invitationToken={token}
          onRegistered={() => setMode('done')}
          onInvitationError={(error) => {
            if (!isInvalidInvitation(error)) return false
            setInvalid(true)
            return true
          }}
        />
      </AuthCard>
    )
  }

  return (
    <AuthCard
      title="Convite para uma organização"
      description="Você foi convidado para participar de uma organização no Veridt."
    >
      <div className="grid gap-3">
        <p className="flex items-start gap-2 text-sm text-muted-foreground">
          <MailIcon className="mt-0.5 size-4 shrink-0" aria-hidden />
          Use a conta do e-mail que recebeu o convite.
        </p>
        <Button asChild>
          <Link to={loginLink}>Já tenho conta: entrar</Link>
        </Button>
        <Button variant="outline" onClick={() => setMode('register')}>
          Criar conta
        </Button>
      </div>
    </AuthCard>
  )
}

/**
 * Destino do link do convite (`/convite?token=…`, `INVITATION_URL` no backend). Nada é enviado
 * ao abrir a página: o aceite e o cadastro são ações da pessoa. O token fica na URL para
 * sobreviver ao login (`?redirect=`).
 */
export function InvitationPage() {
  const [searchParams] = useSearchParams()
  const token = searchParams.get('token')?.trim() ?? ''
  const me = useMe()

  if (!token) return <InvalidInvitation />
  if (me.isPending) {
    return (
      <div className="flex justify-center py-10" role="status" aria-label="Carregando">
        <LoaderCircleIcon className="size-6 animate-spin text-muted-foreground" aria-hidden />
      </div>
    )
  }
  if (me.data) return <AcceptInvitation token={token} email={me.data.email} />
  return <JoinByInvitation token={token} />
}
