import { zodResolver } from '@hookform/resolvers/zod'
import { MailCheckIcon } from 'lucide-react'
import { useState } from 'react'
import { useForm } from 'react-hook-form'
import { Link } from 'react-router'

import {
  applyProblemDetailToForm,
  isTooManyRequests,
  tooManyRequestsMessage,
} from '@/shared/api/problem-detail'
import { FormError } from '@/shared/components/form/FormError'
import { FormTextField } from '@/shared/components/form/FormTextField'
import { Alert, AlertDescription, AlertTitle } from '@/shared/components/ui/alert'
import { Button } from '@/shared/components/ui/button'
import { FieldGroup } from '@/shared/components/ui/field'

import { usePasswordReset } from '../api/auth'
import { AuthCard } from '../components/AuthCard'
import { authLinkClass } from '../lib/styles'
import { passwordResetSchema, type PasswordResetFormValues } from '../schemas/auth'

export function PasswordResetPage() {
  const passwordReset = usePasswordReset()
  const [formError, setFormError] = useState<string | null>(null)

  const form = useForm<PasswordResetFormValues>({
    resolver: zodResolver(passwordResetSchema),
    defaultValues: { email: '' },
  })

  const onSubmit = form.handleSubmit(async (values) => {
    setFormError(null)
    try {
      await passwordReset.mutateAsync(values)
    } catch (error) {
      // 429: o backend passou a limitar os pedidos de redefinição (antes a resposta era sempre 202).
      setFormError(
        isTooManyRequests(error)
          ? tooManyRequestsMessage(error)
          : applyProblemDetailToForm(error, form.setError),
      )
    }
  })

  return (
    <AuthCard
      title="Esqueci a senha"
      description="Informe o e-mail da sua conta para receber as instruções."
      footer={
        <p className="text-right">
          <Link to="/login" className={authLinkClass}>
            Voltar para o login
          </Link>
        </p>
      }
    >
      {passwordReset.isSuccess ? (
        <Alert aria-live="polite">
          <MailCheckIcon />
          <AlertTitle>Verifique seu e-mail</AlertTitle>
          <AlertDescription>
            Se houver uma conta com este e-mail, enviaremos as instruções para criar uma nova senha.
          </AlertDescription>
        </Alert>
      ) : (
        <form onSubmit={onSubmit} noValidate>
          <FieldGroup>
            <FormError message={formError} />
            <FormTextField
              control={form.control}
              name="email"
              label="E-mail"
              type="email"
              autoComplete="email"
              placeholder="seu@email.com"
              autoFocus
            />
            <Button type="submit" className="w-full" disabled={form.formState.isSubmitting}>
              {form.formState.isSubmitting ? 'Enviando…' : 'Enviar instruções'}
            </Button>
          </FieldGroup>
        </form>
      )}
    </AuthCard>
  )
}
