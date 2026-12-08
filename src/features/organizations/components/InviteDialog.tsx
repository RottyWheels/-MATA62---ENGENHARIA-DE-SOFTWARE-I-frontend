import { zodResolver } from '@hookform/resolvers/zod'
import { useState } from 'react'
import { Controller, useForm } from 'react-hook-form'
import { toast } from 'sonner'
import { z } from 'zod'

import { applyProblemDetailToForm } from '@/shared/api/problem-detail'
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
import {
  Field,
  FieldDescription,
  FieldError,
  FieldGroup,
  FieldLabel,
} from '@/shared/components/ui/field'
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/shared/components/ui/select'

import { ALREADY_MEMBER, useInvite } from '../api/management'
import { ROLE_DESCRIPTION, ROLE_LABEL, ROLES } from '../lib/labels'

const EMAIL_MAX_LENGTH = 254

const schema = z.object({
  email: z
    .string()
    .trim()
    .min(1, 'Informe o e-mail.')
    .max(EMAIL_MAX_LENGTH, `O e-mail deve ter no máximo ${EMAIL_MAX_LENGTH} caracteres.`)
    .pipe(z.email('Informe um e-mail válido.')),
  role: z.enum(['ADMINISTRADOR', 'REGISTRADOR', 'CONSULTA']),
})

type Values = z.infer<typeof schema>

const DEFAULT_VALUES: Values = { email: '', role: 'REGISTRADOR' }

type InviteDialogProps = { open: boolean; onOpenChange: (open: boolean) => void }

/** Convida um e-mail com um papel; um convite pendente para o mesmo e-mail é substituído. */
export function InviteDialog({ open, onOpenChange }: InviteDialogProps) {
  const invite = useInvite()
  const [formError, setFormError] = useState<string | null>(null)
  const form = useForm<Values>({ resolver: zodResolver(schema), defaultValues: DEFAULT_VALUES })
  const pending = form.formState.isSubmitting

  const close = (next: boolean) => {
    if (pending) return
    if (!next) {
      form.reset(DEFAULT_VALUES)
      setFormError(null)
    }
    onOpenChange(next)
  }

  const onSubmit = form.handleSubmit(async ({ email, role }) => {
    setFormError(null)
    try {
      const invitation = await invite.mutateAsync({ email: email.toLowerCase(), role })
      toast.success('Convite enviado', {
        description: `${invitation.email} recebeu o link por e-mail. Ele vale 7 dias.`,
      })
      close(false)
    } catch (error) {
      const message = applyProblemDetailToForm(error, form.setError, {
        codeMap: { [ALREADY_MEMBER]: 'email' },
      })
      if (!form.getFieldState('email').error) setFormError(message)
    }
  })

  return (
    <Dialog open={open} onOpenChange={close}>
      <DialogContent className="sm:max-w-md">
        <form onSubmit={onSubmit} noValidate className="grid gap-4">
          <DialogHeader>
            <DialogTitle>Convidar membro</DialogTitle>
            <DialogDescription>
              A pessoa recebe um link por e-mail. Quem já tem conta aceita depois de entrar; quem
              não tem se cadastra pelo link.
            </DialogDescription>
          </DialogHeader>
          <FieldGroup className="gap-4">
            <FormError message={formError} />
            <FormTextField
              control={form.control}
              name="email"
              label="E-mail"
              type="email"
              autoComplete="off"
              maxLength={EMAIL_MAX_LENGTH}
              placeholder="nome@escritorio.com.br"
              description="Convidar de novo o mesmo e-mail substitui o convite anterior."
            />
            <Controller
              control={form.control}
              name="role"
              render={({ field, fieldState }) => (
                <Field data-invalid={fieldState.invalid || undefined}>
                  <FieldLabel htmlFor="convite-papel">Papel</FieldLabel>
                  <Select name={field.name} value={field.value} onValueChange={field.onChange}>
                    <SelectTrigger
                      id="convite-papel"
                      className="w-full"
                      aria-describedby="convite-papel-descricao"
                    >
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
                  <FieldDescription id="convite-papel-descricao">
                    {ROLE_DESCRIPTION[field.value]}
                  </FieldDescription>
                  <FieldError errors={[fieldState.error]} />
                </Field>
              )}
            />
          </FieldGroup>
          <DialogFooter>
            <Button type="button" variant="outline" onClick={() => close(false)} disabled={pending}>
              Cancelar
            </Button>
            <Button type="submit" disabled={pending}>
              {pending ? 'Enviando…' : 'Enviar convite'}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  )
}
