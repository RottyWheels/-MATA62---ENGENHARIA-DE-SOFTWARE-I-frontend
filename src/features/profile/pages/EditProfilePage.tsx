import { ArrowLeftIcon, CircleAlertIcon } from 'lucide-react'
import type { ReactNode } from 'react'
import { Link } from 'react-router'

import { ChangePasswordForm, EditNameForm, EditOabRegistrationsForm, useMe } from '@/features/auth'
import { PageHeader } from '@/shared/components/page/PageHeader'
import { Alert, AlertDescription, AlertTitle } from '@/shared/components/ui/alert'
import { Button } from '@/shared/components/ui/button'
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from '@/shared/components/ui/card'
import { Skeleton } from '@/shared/components/ui/skeleton'

function Section({
  title,
  description,
  children,
}: {
  title: string
  description: string
  children: ReactNode
}) {
  return (
    <Card>
      <CardHeader>
        <CardTitle>{title}</CardTitle>
        <CardDescription>{description}</CardDescription>
      </CardHeader>
      <CardContent>{children}</CardContent>
    </Card>
  )
}

/**
 * Edição do perfil pelo próprio usuário: nome, inscrições na OAB (só advogado) e senha.
 * Cada parte tem a sua rota no backend, então cada uma salva separadamente.
 */
export function EditProfilePage() {
  const me = useMe()

  return (
    <>
      <PageHeader
        title="Editar Perfil"
        description="Altere seu nome, suas inscrições na OAB e sua senha."
        actions={
          <Button asChild variant="outline">
            <Link to="/perfil">
              <ArrowLeftIcon aria-hidden />
              Voltar ao perfil
            </Link>
          </Button>
        }
      />

      {me.isError ? (
        <Alert variant="destructive">
          <CircleAlertIcon />
          <AlertTitle>Não foi possível carregar seus dados</AlertTitle>
          <AlertDescription className="flex flex-col items-start gap-3">
            Verifique sua conexão e tente de novo.
            <Button variant="outline" size="sm" onClick={() => void me.refetch()}>
              Tentar novamente
            </Button>
          </AlertDescription>
        </Alert>
      ) : !me.data ? (
        <div aria-busy className="flex max-w-2xl flex-col gap-6">
          <Skeleton className="h-44 w-full" />
          <Skeleton className="h-72 w-full" />
        </div>
      ) : (
        <div className="flex max-w-2xl flex-col gap-6">
          <Section
            title="Dados pessoais"
            description={`E-mail (${me.data.email}), CPF e tipo de conta não podem ser alterados.`}
          >
            <EditNameForm user={me.data} />
          </Section>

          {me.data.type === 'ADVOGADO' && (
            <Section
              title="Inscrições na OAB"
              description="A lista salva substitui a atual: inclua uma suplementar, registre uma transferência ou corrija um número."
            >
              <EditOabRegistrationsForm user={me.data} />
            </Section>
          )}

          <Section
            title="Senha"
            description="Ao trocar a senha, as outras sessões abertas da sua conta são encerradas."
          >
            <ChangePasswordForm />
          </Section>
        </div>
      )}
    </>
  )
}
