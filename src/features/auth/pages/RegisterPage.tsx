import { InfoIcon } from 'lucide-react'
import { useState } from 'react'
import { Link } from 'react-router'

import { Alert, AlertDescription, AlertTitle } from '@/shared/components/ui/alert'

import { AuthCard } from '../components/AuthCard'
import { CheckEmailNotice } from '../components/CheckEmailNotice'
import { RegisterForm } from '../components/RegisterForm'
import { authLinkClass } from '../lib/styles'

export function RegisterPage() {
  /** E-mail da conta criada: a tela passa a pedir a confirmação. */
  const [registeredEmail, setRegisteredEmail] = useState<string | null>(null)
  /** Instalação dedicada: o cadastro é só pelo link do convite. */
  const [inviteOnly, setInviteOnly] = useState(false)

  // Sem login automático: o backend só libera o login depois do link do e-mail.
  if (registeredEmail) return <CheckEmailNotice email={registeredEmail} />

  const footer = (
    <p className="text-right">
      <Link to="/login" className={authLinkClass}>
        Já tenho uma conta
      </Link>
    </p>
  )

  if (inviteOnly) {
    return (
      <AuthCard title="Cadastro só por convite" footer={footer}>
        <Alert>
          <InfoIcon />
          <AlertTitle>Peça um convite ao administrador</AlertTitle>
          <AlertDescription>
            Nesta instalação, as contas são criadas pelo link do convite enviado por e-mail. Abra o
            link do convite para se cadastrar.
          </AlertDescription>
        </Alert>
      </AuthCard>
    )
  }

  return (
    <AuthCard
      title="Criar conta"
      description="Escolha o tipo de conta e preencha seus dados."
      footer={footer}
    >
      <RegisterForm
        onRegistered={(user) => setRegisteredEmail(user.email)}
        onInviteOnly={() => setInviteOnly(true)}
      />
    </AuthCard>
  )
}
