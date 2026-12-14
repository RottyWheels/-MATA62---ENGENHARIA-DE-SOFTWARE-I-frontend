import type { FieldPath } from 'react-hook-form'

import type { OabRegistrationsFormValues } from '../schemas/auth'

/**
 * Erro do backend numa inscrição (`oabRegistrations[1].number`) → campo da linha no formulário
 * (`oabRegistrations.1.number`). Erros da lista inteira ficam em `oabRegistrations`.
 */
export function resolveOabField(field: string): FieldPath<OabRegistrationsFormValues> | undefined {
  const match = /^oabRegistrations\[(\d+)\]\.(number|state|type)$/.exec(field)
  if (match) {
    const index = Number(match[1])
    return `oabRegistrations.${index}.${match[2] as 'number' | 'state' | 'type'}`
  }
  return field.startsWith('oabRegistrations') ? 'oabRegistrations' : undefined
}
