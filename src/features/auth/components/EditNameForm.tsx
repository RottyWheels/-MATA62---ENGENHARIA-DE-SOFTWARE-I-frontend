import { zodResolver } from '@hookform/resolvers/zod'
import { useState } from 'react'
import { useForm } from 'react-hook-form'
import { toast } from 'sonner'

import { applyProblemDetailToForm } from '@/shared/api/problem-detail'
import { FormError } from '@/shared/components/form/FormError'
import { FormTextField } from '@/shared/components/form/FormTextField'
import { Button } from '@/shared/components/ui/button'
import { FieldGroup } from '@/shared/components/ui/field'

import { useUpdateProfile } from '../api/auth'
import type { User } from '../api/types'
import {
  FULL_NAME_MAX_LENGTH,
  normalizeFullName,
  profileNameSchema,
  type ProfileNameFormValues,
} from '../schemas/auth'

/** Nome do usuário (`PATCH /api/me`). E-mail, CPF e tipo de conta não mudam. */
export function EditNameForm({ user }: { user: User }) {
  const updateProfile = useUpdateProfile()
  const [formError, setFormError] = useState<string | null>(null)
  const form = useForm<ProfileNameFormValues>({
    resolver: zodResolver(profileNameSchema),
    defaultValues: { fullName: user.fullName },
  })

  const onSubmit = form.handleSubmit(async ({ fullName }) => {
    setFormError(null)
    try {
      const updated = await updateProfile.mutateAsync({ fullName: normalizeFullName(fullName) })
      form.reset({ fullName: updated.fullName })
      toast.success('Nome atualizado', {
        description: 'Os registros já feitos mantêm o nome da época da captura.',
      })
    } catch (error) {
      setFormError(applyProblemDetailToForm(error, form.setError))
    }
  })

  return (
    <form onSubmit={onSubmit} noValidate>
      <FieldGroup className="gap-4">
        <FormError message={formError} />
        <FormTextField
          control={form.control}
          name="fullName"
          label="Nome completo"
          autoComplete="name"
          maxLength={FULL_NAME_MAX_LENGTH}
        />
        <Button
          type="submit"
          className="w-fit"
          disabled={!form.formState.isDirty || form.formState.isSubmitting}
        >
          {form.formState.isSubmitting ? 'Salvando…' : 'Salvar nome'}
        </Button>
      </FieldGroup>
    </form>
  )
}
