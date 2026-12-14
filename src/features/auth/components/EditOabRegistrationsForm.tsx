import { zodResolver } from '@hookform/resolvers/zod'
import { useState } from 'react'
import { useForm } from 'react-hook-form'
import { toast } from 'sonner'

import { applyProblemDetailToForm } from '@/shared/api/problem-detail'
import { FormError } from '@/shared/components/form/FormError'
import { Button } from '@/shared/components/ui/button'
import { FieldGroup } from '@/shared/components/ui/field'

import { useUpdateOabRegistrations } from '../api/auth'
import type { OabRegistration, User } from '../api/types'
import { resolveOabField } from '../lib/oab-errors'
import {
  emptyOabRegistration,
  oabRegistrationsSchema,
  toUpdateOabRegistrationsRequest,
  type OabRegistrationsFormValues,
} from '../schemas/auth'
import { OabRegistrationsField } from './OabRegistrationsField'

function toFormValues(registrations: OabRegistration[]): OabRegistrationsFormValues {
  return {
    oabRegistrations:
      registrations.length > 0
        ? registrations.map(({ number, state, type }) => ({ number, state, type }))
        : [emptyOabRegistration()],
  }
}

/**
 * Inscrições na OAB do advogado (`PUT /api/me/oab-registrations`). A lista enviada substitui
 * a atual: serve para nova suplementar, transferência, cancelamento ou correção.
 */
export function EditOabRegistrationsForm({ user }: { user: User }) {
  const updateOab = useUpdateOabRegistrations()
  const [formError, setFormError] = useState<string | null>(null)
  const form = useForm<OabRegistrationsFormValues>({
    resolver: zodResolver(oabRegistrationsSchema),
    defaultValues: toFormValues(user.oabRegistrations),
  })

  const onSubmit = form.handleSubmit(async (values) => {
    setFormError(null)
    try {
      const updated = await updateOab.mutateAsync(toUpdateOabRegistrationsRequest(values))
      form.reset(toFormValues(updated.oabRegistrations))
      toast.success('Inscrições na OAB atualizadas')
    } catch (error) {
      setFormError(
        applyProblemDetailToForm(error, form.setError, {
          resolveField: resolveOabField,
          codeMap: { OAB_JA_CADASTRADA: 'oabRegistrations' },
        }),
      )
    }
  })

  return (
    <form onSubmit={onSubmit} noValidate>
      <FieldGroup className="gap-4">
        <FormError message={formError} />
        <OabRegistrationsField control={form.control} trigger={form.trigger} watch={form.watch} />
        <Button
          type="submit"
          className="w-fit"
          disabled={!form.formState.isDirty || form.formState.isSubmitting}
        >
          {form.formState.isSubmitting ? 'Salvando…' : 'Salvar inscrições'}
        </Button>
      </FieldGroup>
    </form>
  )
}
