import { PlusIcon, Trash2Icon } from 'lucide-react'
import { useEffect } from 'react'
import {
  Controller,
  useFieldArray,
  useFormState,
  useWatch,
  type Control,
  type FieldValues,
  type UseFormTrigger,
  type UseFormWatch,
} from 'react-hook-form'

import { UFS } from '@/shared/lib/validators'
import { FormTextField } from '@/shared/components/form/FormTextField'
import { Button } from '@/shared/components/ui/button'
import { Field, FieldError, FieldLabel, FieldLegend, FieldSet } from '@/shared/components/ui/field'
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/shared/components/ui/select'

import {
  emptyOabRegistration,
  OAB_MAX_REGISTRATIONS,
  OAB_REGISTRATION_TYPE_LABELS,
  OAB_REGISTRATION_TYPES,
  type OabRegistrationsFormValues,
} from '../schemas/auth'

/** Qualquer formulário com a lista `oabRegistrations`: o cadastro e a edição do perfil. */
type Props<T extends FieldValues & OabRegistrationsFormValues> = {
  control: Control<T>
  trigger: UseFormTrigger<T>
  watch: UseFormWatch<T>
}

/** Id do campo de número gerado pelo `FormTextField` (`campo-` + nome com `-`). */
const numberInputId = (index: number) => `campo-oabRegistrations-${index}-number`

/**
 * Inscrições na OAB do advogado (o backend aceita várias: principal, suplementares
 * e de estagiário). Número (até 6 dígitos) e UF (lista) ficam em campos separados.
 */
export function OabRegistrationsField<T extends FieldValues & OabRegistrationsFormValues>(
  props: Props<T>,
) {
  // O React Hook Form não confere caminhos num formulário genérico: o tipo de `Props`
  // garante a lista `oabRegistrations`, e aqui o formulário é visto só por ela.
  const { control, trigger, watch } = props as unknown as Props<OabRegistrationsFormValues>
  const { fields, append, remove } = useFieldArray({ control, name: 'oabRegistrations' })
  const registrations = useWatch({ control, name: 'oabRegistrations' })
  const { errors, isSubmitted } = useFormState({ control, name: 'oabRegistrations' })
  const listError = errors.oabRegistrations?.root ?? errors.oabRegistrations
  const listErrorMessage = typeof listError?.message === 'string' ? listError.message : undefined

  // "Só uma principal" e "repetida" dependem de outras linhas. Depois do primeiro
  // envio, o React Hook Form revalida só o campo alterado, o que deixaria o erro
  // velho na outra linha; por isso a lista inteira é revalidada quando o usuário
  // edita uma inscrição. Só edições (`type === 'change'`): revalidar logo após o
  // envio apagaria os erros vindos do backend.
  useEffect(() => {
    if (!isSubmitted) return
    const subscription = watch((_, { name, type }) => {
      if (type === 'change' && name?.startsWith('oabRegistrations.')) {
        void trigger('oabRegistrations')
      }
    })
    return () => subscription.unsubscribe()
  }, [isSubmitted, trigger, watch])

  const addRegistration = () => {
    // Sem nenhuma principal, a nova linha já vem como principal.
    const hasPrincipal = registrations.some((r) => r.type === 'PRINCIPAL')
    append(emptyOabRegistration(hasPrincipal ? 'SUPLEMENTAR' : 'PRINCIPAL'), { shouldFocus: true })
  }

  const removeRegistration = (index: number) => {
    remove(index)
    // Tirar uma linha pode resolver (ou criar) erro em outra.
    if (isSubmitted) void trigger('oabRegistrations')
    // O botão some com a linha: leva o foco para o número da linha anterior.
    document.getElementById(numberInputId(index - 1))?.focus()
  }

  return (
    <FieldSet className="gap-3">
      <FieldLegend variant="label">Inscrições na OAB</FieldLegend>

      <ul className="flex flex-col gap-3">
        {fields.map((item, index) => {
          const position = index + 1
          const first = index === 0
          const stateId = `campo-oabRegistrations-${index}-state`
          const typeId = `campo-oabRegistrations-${index}-type`
          return (
            <li key={item.id} className="grid grid-cols-[1fr_5.5rem_8.5rem_auto] items-start gap-2">
              <FormTextField
                control={control}
                name={`oabRegistrations.${index}.number`}
                label={first ? 'Número da OAB' : `Número da OAB, inscrição ${position}`}
                hideLabel={!first}
                placeholder="000000"
                inputMode="numeric"
                maxLength={6}
              />
              <Controller
                control={control}
                name={`oabRegistrations.${index}.state`}
                render={({ field, fieldState }) => (
                  <Field data-invalid={fieldState.invalid || undefined}>
                    <FieldLabel htmlFor={stateId} className={first ? undefined : 'sr-only'}>
                      {first ? 'UF' : `UF da inscrição ${position}`}
                    </FieldLabel>
                    <Select name={field.name} value={field.value} onValueChange={field.onChange}>
                      <SelectTrigger
                        id={stateId}
                        ref={field.ref}
                        onBlur={field.onBlur}
                        className="w-full"
                        aria-invalid={fieldState.invalid || undefined}
                        aria-describedby={fieldState.error ? `${stateId}-erro` : undefined}
                      >
                        <SelectValue placeholder="UF" />
                      </SelectTrigger>
                      <SelectContent>
                        {UFS.map(({ sigla, nome }) => (
                          <SelectItem key={sigla} value={sigla} title={nome}>
                            {sigla}
                          </SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                    <FieldError id={`${stateId}-erro`} errors={[fieldState.error]} />
                  </Field>
                )}
              />
              <Controller
                control={control}
                name={`oabRegistrations.${index}.type`}
                render={({ field, fieldState }) => (
                  <Field data-invalid={fieldState.invalid || undefined}>
                    <FieldLabel htmlFor={typeId} className={first ? undefined : 'sr-only'}>
                      {first ? 'Tipo' : `Tipo da inscrição ${position}`}
                    </FieldLabel>
                    <Select name={field.name} value={field.value} onValueChange={field.onChange}>
                      <SelectTrigger
                        id={typeId}
                        ref={field.ref}
                        onBlur={field.onBlur}
                        className="w-full"
                        aria-invalid={fieldState.invalid || undefined}
                        aria-describedby={fieldState.error ? `${typeId}-erro` : undefined}
                      >
                        <SelectValue />
                      </SelectTrigger>
                      <SelectContent>
                        {OAB_REGISTRATION_TYPES.map((value) => (
                          <SelectItem key={value} value={value}>
                            {OAB_REGISTRATION_TYPE_LABELS[value]}
                          </SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                    <FieldError id={`${typeId}-erro`} errors={[fieldState.error]} />
                  </Field>
                )}
              />
              {/* A primeira linha não tem botão de remover: advogado precisa de ao menos uma. */}
              <div className={first ? 'w-8' : undefined}>
                {!first && (
                  <Button
                    type="button"
                    variant="ghost"
                    size="icon"
                    aria-label={`Remover inscrição ${position}`}
                    onClick={() => removeRegistration(index)}
                  >
                    <Trash2Icon />
                  </Button>
                )}
              </div>
            </li>
          )
        })}
      </ul>

      {listErrorMessage && <FieldError>{listErrorMessage}</FieldError>}

      {fields.length < OAB_MAX_REGISTRATIONS && (
        <Button
          type="button"
          variant="ghost"
          size="sm"
          className="w-fit px-1 text-primary hover:text-primary"
          onClick={addRegistration}
        >
          <PlusIcon />
          Adicionar inscrição
        </Button>
      )}
    </FieldSet>
  )
}
