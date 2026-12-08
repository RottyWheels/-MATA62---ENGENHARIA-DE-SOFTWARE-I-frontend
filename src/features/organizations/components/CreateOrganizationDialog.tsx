import { zodResolver } from '@hookform/resolvers/zod'
import { useState } from 'react'
import { useForm } from 'react-hook-form'
import { useNavigate } from 'react-router'
import { toast } from 'sonner'
import { z } from 'zod'

import { applyProblemDetailToForm, getProblemDetail } from '@/shared/api/problem-detail'
import { FormError } from '@/shared/components/form/FormError'
import { FormTextField } from '@/shared/components/form/FormTextField'
import { Button } from '@/shared/components/ui/button'
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/shared/components/ui/dialog'
import { FieldGroup } from '@/shared/components/ui/field'

import { ORGANIZATION_CREATION_UNAVAILABLE, useCreateOrganization } from '../api/management'
import { useSelectOrganization } from '../api/organizations'
import { publishOrganizationChange } from '../lib/tab-sync'

export const ORGANIZATION_NAME_MAX_LENGTH = 150

const schema = z.object({
  name: z
    .string()
    .trim()
    .min(1, 'Informe o nome do escritório.')
    .max(ORGANIZATION_NAME_MAX_LENGTH, `Use no máximo ${ORGANIZATION_NAME_MAX_LENGTH} caracteres.`),
})

type Values = z.infer<typeof schema>

type CreateOrganizationDialogProps = {
  open: boolean
  onOpenChange: (open: boolean) => void
}

/**
 * Cria um escritório com o usuário como administrador e passa a mostrá-lo, já na tela
 * "Organização", onde se convidam os membros.
 */
export function CreateOrganizationDialog({ open, onOpenChange }: CreateOrganizationDialogProps) {
  const navigate = useNavigate()
  const create = useCreateOrganization()
  const select = useSelectOrganization()
  const [formError, setFormError] = useState<string | null>(null)
  const form = useForm<Values>({ resolver: zodResolver(schema), defaultValues: { name: '' } })
  const pending = form.formState.isSubmitting

  const close = (next: boolean) => {
    if (pending) return
    if (!next) {
      form.reset()
      setFormError(null)
    }
    onOpenChange(next)
  }

  const onSubmit = form.handleSubmit(async ({ name }) => {
    setFormError(null)
    let created
    try {
      created = await create.mutateAsync({ name, type: 'ESCRITORIO' })
    } catch (error) {
      if (getProblemDetail(error)?.code === ORGANIZATION_CREATION_UNAVAILABLE) {
        setFormError('Nesta instalação não é possível criar escritórios.')
        return
      }
      setFormError(applyProblemDetailToForm(error, form.setError))
      return
    }
    toast.success('Escritório criado', {
      description: `Você é administrador de ${created.name ?? name}. Convide os membros.`,
    })
    close(false)
    try {
      const selected = await select.mutateAsync(created.id)
      publishOrganizationChange(selected.id)
      await navigate('/organizacao')
    } catch {
      // O escritório já existe: dá para escolhê-lo no seletor de organizações.
    }
  })

  return (
    <Dialog open={open} onOpenChange={close}>
      <DialogContent className="sm:max-w-md">
        <form onSubmit={onSubmit} noValidate className="grid gap-4">
          <DialogHeader>
            <DialogTitle>Criar escritório</DialogTitle>
            <DialogDescription>
              Você será o administrador e poderá convidar outras pessoas. Os créditos e os registros
              do escritório são separados dos da sua conta pessoal.
            </DialogDescription>
          </DialogHeader>
          <FieldGroup className="gap-4">
            <FormError message={formError} />
            <FormTextField
              control={form.control}
              name="name"
              label="Nome do escritório"
              maxLength={ORGANIZATION_NAME_MAX_LENGTH}
              placeholder="Ex.: Moraes & Lima Advogados"
              autoComplete="organization"
            />
          </FieldGroup>
          <DialogFooter>
            <Button type="button" variant="outline" onClick={() => close(false)} disabled={pending}>
              Cancelar
            </Button>
            <Button type="submit" disabled={pending}>
              {pending ? 'Criando…' : 'Criar escritório'}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  )
}
