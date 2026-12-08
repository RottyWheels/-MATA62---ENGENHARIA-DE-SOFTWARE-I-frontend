import { zodResolver } from '@hookform/resolvers/zod'
import { useState } from 'react'
import { Controller, useForm, useWatch, type FieldPath } from 'react-hook-form'

import { applyProblemDetailToForm, getProblemDetail } from '@/shared/api/problem-detail'
import { FormError } from '@/shared/components/form/FormError'
import { FormTextField } from '@/shared/components/form/FormTextField'
import { Button } from '@/shared/components/ui/button'
import { FieldError, FieldGroup, FieldLegend, FieldSet } from '@/shared/components/ui/field'
import { RadioGroup, RadioGroupItem } from '@/shared/components/ui/radio-group'
import { CPF_MASK } from '@/shared/lib/validators'

import { useRegister, useRegisterByInvitation } from '../api/auth'
import type { User } from '../api/types'
import {
  EMAIL_MAX_LENGTH,
  FULL_NAME_MAX_LENGTH,
  invitationRegisterSchema,
  PASSWORD_HINT,
  registerDefaultValues,
  registerSchema,
  toRegisterRequest,
  type RegisterFormValues,
} from '../schemas/auth'
import { OabRegistrationsField } from './OabRegistrationsField'

/** Instalação dedicada: só se cadastra pelo link do convite. */
export const INVITE_ONLY_REGISTRATION = 'CADASTRO_SOMENTE_POR_CONVITE'

/**
 * Traduz o campo do backend para o formulário:
 * `oabRegistrations[1].number` → `oabRegistrations.1.number`, `[1].state` → `.1.state`.
 */
function resolveOabField(field: string): FieldPath<RegisterFormValues> | undefined {
  const match = /^oabRegistrations\[(\d+)\]\.(number|state|type)$/.exec(field)
  if (match) {
    const index = Number(match[1])
    return `oabRegistrations.${index}.${match[2] as 'number' | 'state' | 'type'}`
  }
  return field.startsWith('oabRegistrations') ? 'oabRegistrations' : undefined
}

const USER_TYPES = [
  { value: 'COMUM', label: 'Usuário Comum' },
  { value: 'ADVOGADO', label: 'Advogado' },
] as const

type RegisterFormProps = {
  /** Cadastro pelo link do convite: sem o campo de e-mail, que vem do convite. */
  invitationToken?: string
  onRegistered: (user: User) => void
  /** O backend só aceita cadastro por convite (422 `CADASTRO_SOMENTE_POR_CONVITE`). */
  onInviteOnly?: () => void
  /** Erros do convite (token inválido, vencido), tratados por quem chama. */
  onInvitationError?: (error: unknown) => boolean
}

/** Formulário de cadastro, usado em `/cadastro` e, sem o e-mail, em `/convite`. */
export function RegisterForm({
  invitationToken,
  onRegistered,
  onInviteOnly,
  onInvitationError,
}: RegisterFormProps) {
  const register = useRegister()
  const registerByInvitation = useRegisterByInvitation()
  const [formError, setFormError] = useState<string | null>(null)
  const byInvitation = invitationToken !== undefined

  const form = useForm<RegisterFormValues>({
    // No convite, o e-mail não aparece nem é conferido.
    resolver: zodResolver(byInvitation ? invitationRegisterSchema : registerSchema),
    defaultValues: registerDefaultValues,
  })
  const type = useWatch({ control: form.control, name: 'type' })
  const isLawyer = type === 'ADVOGADO'

  const onSubmit = form.handleSubmit(async (values) => {
    setFormError(null)
    try {
      const { email, ...request } = toRegisterRequest(values)
      const user = byInvitation
        ? await registerByInvitation.mutateAsync({ ...request, token: invitationToken })
        : await register.mutateAsync({ ...request, email })
      onRegistered(user)
    } catch (error) {
      if (!byInvitation && getProblemDetail(error)?.code === INVITE_ONLY_REGISTRATION) {
        onInviteOnly?.()
        return
      }
      if (byInvitation && onInvitationError?.(error)) return
      setFormError(
        applyProblemDetailToForm(error, form.setError, {
          resolveField: resolveOabField,
          codeMap: {
            EMAIL_JA_CADASTRADO: 'email',
            CPF_JA_CADASTRADO: 'cpf',
            OAB_JA_CADASTRADA: 'oabRegistrations',
          },
        }),
      )
    }
  })

  return (
    <form onSubmit={onSubmit} noValidate>
      <FieldGroup className="gap-5">
        <FormError message={formError} />

        {/* Seletor segmentado (Figma), com semântica de radio para leitores de tela. */}
        <Controller
          control={form.control}
          name="type"
          render={({ field, fieldState }) => (
            <FieldSet>
              <FieldLegend className="sr-only">Tipo de conta</FieldLegend>
              <RadioGroup
                name={field.name}
                value={field.value}
                onValueChange={field.onChange}
                className="grid grid-cols-2 gap-1 rounded-lg bg-muted p-1"
              >
                {USER_TYPES.map((option) => (
                  <label
                    key={option.value}
                    htmlFor={`tipo-${option.value}`}
                    className="relative flex h-8 cursor-pointer items-center justify-center rounded-md text-sm font-medium text-muted-foreground transition-colors has-focus-visible:ring-3 has-focus-visible:ring-ring/50 has-data-[state=checked]:bg-background has-data-[state=checked]:text-foreground has-data-[state=checked]:shadow-sm"
                  >
                    <RadioGroupItem
                      value={option.value}
                      id={`tipo-${option.value}`}
                      className="sr-only"
                    />
                    {option.label}
                  </label>
                ))}
              </RadioGroup>
              <FieldError errors={[fieldState.error]} />
            </FieldSet>
          )}
        />

        <FormTextField
          control={form.control}
          name="fullName"
          label="Nome completo"
          autoComplete="name"
          maxLength={FULL_NAME_MAX_LENGTH}
          placeholder="Seu nome completo"
        />
        {!byInvitation && (
          <FormTextField
            control={form.control}
            name="email"
            label="E-mail"
            type="email"
            autoComplete="email"
            maxLength={EMAIL_MAX_LENGTH}
            placeholder="seu@email.com"
          />
        )}

        <FormTextField
          control={form.control}
          name="cpf"
          label="CPF"
          mask={CPF_MASK}
          inputMode="numeric"
          placeholder="000.000.000-00"
        />

        {isLawyer && (
          <OabRegistrationsField control={form.control} trigger={form.trigger} watch={form.watch} />
        )}

        <FormTextField
          control={form.control}
          name="password"
          label="Senha"
          type="password"
          autoComplete="new-password"
          placeholder="••••••••••"
          description={PASSWORD_HINT}
        />
        <FormTextField
          control={form.control}
          name="confirmPassword"
          label="Confirmar senha"
          type="password"
          autoComplete="new-password"
          placeholder="••••••••••"
        />

        <Button type="submit" className="w-full" disabled={form.formState.isSubmitting}>
          {form.formState.isSubmitting ? 'Criando conta…' : 'Criar conta'}
        </Button>
      </FieldGroup>
    </form>
  )
}
