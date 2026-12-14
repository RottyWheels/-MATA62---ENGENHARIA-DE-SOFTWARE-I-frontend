import { zodResolver } from '@hookform/resolvers/zod'
import { useState } from 'react'
import { useForm } from 'react-hook-form'
import { toast } from 'sonner'

import {
  applyProblemDetailToForm,
  getProblemDetail,
  isTooManyRequests,
  tooManyRequestsMessage,
} from '@/shared/api/problem-detail'
import { FormError } from '@/shared/components/form/FormError'
import { FormTextField } from '@/shared/components/form/FormTextField'
import { Button } from '@/shared/components/ui/button'
import { FieldGroup } from '@/shared/components/ui/field'

import { useChangePassword } from '../api/auth'
import {
  changePasswordDefaultValues,
  changePasswordSchema,
  PASSWORD_HINT,
  PASSWORD_MAX_LENGTH,
  type ChangePasswordFormValues,
} from '../schemas/auth'

const WRONG_CURRENT_PASSWORD = 'SENHA_ATUAL_INCORRETA'

/** Troca de senha com a sessão aberta (`PUT /api/me/password`), exigindo a senha atual. */
export function ChangePasswordForm() {
  const changePassword = useChangePassword()
  const [formError, setFormError] = useState<string | null>(null)
  const form = useForm<ChangePasswordFormValues>({
    resolver: zodResolver(changePasswordSchema),
    defaultValues: changePasswordDefaultValues,
  })

  const onSubmit = form.handleSubmit(async ({ currentPassword, password }) => {
    setFormError(null)
    try {
      await changePassword.mutateAsync({ currentPassword, newPassword: password })
      form.reset(changePasswordDefaultValues)
      toast.success('Senha alterada', {
        description:
          'Você continua conectado aqui; as outras sessões da sua conta foram encerradas.',
      })
    } catch (error) {
      if (isTooManyRequests(error)) {
        setFormError(tooManyRequestsMessage(error))
        return
      }
      const message = applyProblemDetailToForm(error, form.setError, {
        fieldMap: { newPassword: 'password' },
        codeMap: { [WRONG_CURRENT_PASSWORD]: 'currentPassword' },
      })
      // Senha atual errada já aparece no campo: o alerta do topo só repetiria a mensagem.
      if (getProblemDetail(error)?.code !== WRONG_CURRENT_PASSWORD) setFormError(message)
    }
  })

  return (
    <form onSubmit={onSubmit} noValidate>
      <FieldGroup className="gap-4">
        <FormError message={formError} />
        <FormTextField
          control={form.control}
          name="currentPassword"
          label="Senha atual"
          type="password"
          autoComplete="current-password"
          maxLength={PASSWORD_MAX_LENGTH}
        />
        <FormTextField
          control={form.control}
          name="password"
          label="Nova senha"
          type="password"
          autoComplete="new-password"
          description={PASSWORD_HINT}
          maxLength={PASSWORD_MAX_LENGTH}
        />
        <FormTextField
          control={form.control}
          name="confirmPassword"
          label="Confirmar nova senha"
          type="password"
          autoComplete="new-password"
          maxLength={PASSWORD_MAX_LENGTH}
        />
        <Button type="submit" className="w-fit" disabled={form.formState.isSubmitting}>
          {form.formState.isSubmitting ? 'Alterando…' : 'Alterar senha'}
        </Button>
      </FieldGroup>
    </form>
  )
}
