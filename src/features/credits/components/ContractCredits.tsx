import { zodResolver } from '@hookform/resolvers/zod'
import { CircleAlertIcon, CoinsIcon } from 'lucide-react'
import { useRef, useState, type FormEvent } from 'react'
import { Controller, useForm } from 'react-hook-form'
import { toast } from 'sonner'
import { z } from 'zod'

import { useMe } from '@/features/auth'
import { usePermission } from '@/features/organizations'
import { applyProblemDetailToForm } from '@/shared/api/problem-detail'
import { FormError } from '@/shared/components/form/FormError'
import { FormTextField } from '@/shared/components/form/FormTextField'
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
import { Field, FieldDescription, FieldError, FieldLabel } from '@/shared/components/ui/field'
import { Skeleton } from '@/shared/components/ui/skeleton'
import { formatCredits, formatDateTime, formatNumber } from '@/shared/lib/format'
import { cn } from '@/shared/lib/utils'

import { useBalance, useGrantCredits, useGrants } from '../api/credits'
import type { ContractGrantRequest } from '../api/types'

const MAX_QUANTITY = 1_000_000
const JUSTIFICATION_MAX_LENGTH = 500

const schema = z.object({
  quantity: z
    .string()
    .trim()
    .min(1, 'Informe a quantidade.')
    .regex(/^\d+$/, 'Use só números inteiros.')
    .refine((v) => Number(v) >= 1 && Number(v) <= MAX_QUANTITY, {
      message: `De 1 a ${formatNumber(MAX_QUANTITY)} créditos.`,
    }),
  justification: z
    .string()
    .trim()
    .min(1, 'Informe a justificativa.')
    .max(JUSTIFICATION_MAX_LENGTH, `Use no máximo ${JUSTIFICATION_MAX_LENGTH} caracteres.`),
})

type Values = z.infer<typeof schema>

const DEFAULT_VALUES: Values = { quantity: '', justification: '' }

/** Concede créditos à organização ativa (só administrador). */
function GrantForm() {
  const grant = useGrantCredits()
  const [formError, setFormError] = useState<string | null>(null)
  const form = useForm<Values>({ resolver: zodResolver(schema), defaultValues: DEFAULT_VALUES })
  // Como na compra: repetir o mesmo envio (ex.: queda de rede) reusa a chave e não concede
  // em dobro; uma concessão diferente ganha uma chave nova.
  const attempt = useRef<{ key: string; body: string } | null>(null)
  const keyFor = (request: ContractGrantRequest) => {
    const body = JSON.stringify(request)
    if (attempt.current?.body !== body) attempt.current = { key: crypto.randomUUID(), body }
    return attempt.current.key
  }

  const submit = (event: FormEvent<HTMLFormElement>) =>
    form.handleSubmit(async (values) => {
      setFormError(null)
      const body = { quantity: Number(values.quantity), justification: values.justification.trim() }
      try {
        const created = await grant.mutateAsync({ body, idempotencyKey: keyFor(body) })
        attempt.current = null
        form.reset(DEFAULT_VALUES)
        toast.success('Créditos concedidos', {
          description: `${formatNumber(created.quantity)} créditos entraram no saldo da organização.`,
        })
      } catch (error) {
        setFormError(applyProblemDetailToForm(error, form.setError))
      }
    })(event)

  return (
    <Card>
      <CardHeader>
        <CardTitle>
          <h2>Conceder créditos</h2>
        </CardTitle>
        <CardDescription>
          A concessão entra no extrato com origem Contrato e fica registrada na auditoria. A Veridt
          fatura pelo consumo do contrato, não por este saldo.
        </CardDescription>
      </CardHeader>
      <CardContent>
        <form
          onSubmit={(event) => void submit(event)}
          noValidate
          className="grid gap-4 md:grid-cols-[12rem_1fr]"
        >
          <div className="md:col-span-2">
            <FormError message={formError} />
          </div>
          <FormTextField
            control={form.control}
            name="quantity"
            label="Quantidade"
            inputMode="numeric"
            placeholder="100"
          />
          <Controller
            control={form.control}
            name="justification"
            render={({ field, fieldState }) => (
              <Field data-invalid={fieldState.invalid || undefined}>
                <FieldLabel htmlFor="concessao-justificativa">Justificativa</FieldLabel>
                <textarea
                  {...field}
                  id="concessao-justificativa"
                  rows={3}
                  maxLength={JUSTIFICATION_MAX_LENGTH}
                  aria-invalid={fieldState.invalid || undefined}
                  aria-describedby="concessao-justificativa-descricao"
                  placeholder="Ex.: cota do 1º trimestre do contrato 12/2026"
                  className={cn(
                    'w-full min-w-0 rounded-lg border border-input bg-transparent px-2.5 py-1.5 text-base transition-colors outline-none placeholder:text-muted-foreground focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/50 aria-invalid:border-destructive aria-invalid:ring-3 aria-invalid:ring-destructive/20 md:text-sm dark:bg-input/30',
                  )}
                />
                <FieldDescription id="concessao-justificativa-descricao">
                  Fica com a concessão, para quem consulta os créditos.
                </FieldDescription>
                <FieldError errors={[fieldState.error]} />
              </Field>
            )}
          />
          <div className="md:col-span-2">
            <Button type="submit" disabled={form.formState.isSubmitting}>
              <CoinsIcon aria-hidden />
              {form.formState.isSubmitting ? 'Concedendo…' : 'Conceder créditos'}
            </Button>
          </div>
        </form>
      </CardContent>
    </Card>
  )
}

/** As 50 concessões mais recentes da organização ativa. */
function GrantsList() {
  const grants = useGrants()
  const { data: me } = useMe()

  return (
    <Card>
      <CardHeader>
        <CardTitle>
          <h2>Concessões</h2>
        </CardTitle>
        <CardDescription>As 50 mais recentes da organização ativa.</CardDescription>
      </CardHeader>
      <CardContent>
        {grants.isPending ? (
          <Skeleton className="h-12 w-full" aria-label="Carregando concessões" />
        ) : grants.isError ? (
          <Alert variant="destructive">
            <CircleAlertIcon />
            <AlertTitle>Não foi possível carregar as concessões</AlertTitle>
            <AlertDescription>
              <Button variant="outline" size="sm" onClick={() => void grants.refetch()}>
                Tentar novamente
              </Button>
            </AlertDescription>
          </Alert>
        ) : grants.data.length === 0 ? (
          <p className="text-sm text-muted-foreground">Nenhuma concessão ainda.</p>
        ) : (
          <ul className="divide-y" aria-label="Concessões">
            {grants.data.map((grant) => (
              <li
                key={grant.id}
                className="flex flex-wrap gap-x-4 gap-y-1 py-3 first:pt-0 last:pb-0"
              >
                <p className="w-32 shrink-0 font-medium">
                  +{formatNumber(grant.quantity)} créditos
                </p>
                <div className="min-w-0 flex-1 basis-48">
                  <p className="text-sm break-words">{grant.justification}</p>
                  <p className="text-xs text-muted-foreground">
                    {formatDateTime(grant.createdAt)}
                    {grant.grantedBy === me?.id && ' · concedida por você'}
                  </p>
                </div>
              </li>
            ))}
          </ul>
        )}
      </CardContent>
    </Card>
  )
}

/**
 * Créditos numa instalação por contrato: a organização não compra; o administrador concede uma
 * cota interna. Quem só consulta os créditos vê o saldo e as concessões.
 */
export function ContractCredits() {
  const balance = useBalance()
  const canGrant = usePermission('GERIR_ORGANIZACAO')

  return (
    <>
      <PageHeader
        title="Créditos"
        description={`Saldo de créditos da organização ativa: ${formatCredits(balance.data?.balance)}`}
      />
      <div className="grid gap-6">
        {canGrant ? (
          <GrantForm />
        ) : (
          <p className="text-sm text-muted-foreground">
            Nesta instalação os créditos não são vendidos: o administrador da organização os concede
            pelo contrato.
          </p>
        )}
        <GrantsList />
      </div>
    </>
  )
}
