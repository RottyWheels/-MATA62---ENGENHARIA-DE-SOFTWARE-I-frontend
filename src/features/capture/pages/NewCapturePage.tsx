import { zodResolver } from '@hookform/resolvers/zod'
import { useRef, useState } from 'react'
import { useForm, useWatch } from 'react-hook-form'
import { useLocation, useNavigate } from 'react-router'

import { useBalance } from '@/features/credits'
import { applyProblemDetailToForm, getProblemDetail } from '@/shared/api/problem-detail'
import { FormError } from '@/shared/components/form/FormError'
import { FormTextField } from '@/shared/components/form/FormTextField'
import { PageHeader } from '@/shared/components/page/PageHeader'
import { Button } from '@/shared/components/ui/button'

import {
  CAPTURE_CAPACITY_EXHAUSTED,
  INSUFFICIENT_CREDITS,
  URL_NOT_ALLOWED,
  useCreateCapture,
} from '../api/capture'
import { CaptureCostNotice } from '../components/CaptureCostNotice'
import { CaptureTypeField } from '../components/CaptureTypeField'
import { startCost } from '../lib/pricing'
import {
  CAPTURE_TITLE_MAX_LENGTH,
  CAPTURE_URL_MAX_LENGTH,
  newCaptureDefaultValues,
  newCaptureSchema,
  toCreateCaptureRequest,
  type NewCaptureFormValues,
} from '../schemas/capture'
import { CAPTURE_TYPES, type CaptureType } from '../types'

/** Dados que voltam ao formulário ("Tentar de novo", "Alterar endereço"). */
export type NewCapturePrefill = Partial<NewCaptureFormValues>

function readPrefill(state: unknown): NewCapturePrefill {
  if (typeof state !== 'object' || state === null) return {}
  const { title, url, type } = state as Record<string, unknown>
  return {
    ...(typeof title === 'string' && { title }),
    ...(typeof url === 'string' && { url }),
    ...(CAPTURE_TYPES.includes(type as CaptureType) && { type: type as CaptureType }),
  }
}

/**
 * `Idempotency-Key` do pedido: a mesma enquanto os dados não mudam, para que repetir o
 * envio (queda de rede, sem vaga) devolva a mesma captura em vez de cobrar de novo.
 */
function useIdempotencyKey() {
  const current = useRef<{ signature: string; key: string } | null>(null)
  return (signature: string) => {
    if (current.current?.signature !== signature) {
      current.current = { signature, key: crypto.randomUUID() }
    }
    return current.current.key
  }
}

/** Novo Registro (REQ 08): título, endereço e o tipo, Tela ou Vídeo, antes de começar. */
export function NewCapturePage() {
  const navigate = useNavigate()
  const location = useLocation()
  const balanceQuery = useBalance()
  const create = useCreateCapture()
  const keyFor = useIdempotencyKey()
  const [formError, setFormError] = useState<string | null>(null)
  // O backend é quem decide: um 402 vale mesmo que o saldo na tela pareça suficiente.
  const [rejectedFor, setRejectedFor] = useState<CaptureType | null>(null)

  const form = useForm<NewCaptureFormValues>({
    resolver: zodResolver(newCaptureSchema),
    defaultValues: { ...newCaptureDefaultValues, ...readPrefill(location.state) },
  })

  const type = useWatch({ control: form.control, name: 'type' })
  const balance = balanceQuery.data?.balance
  const insufficient = rejectedFor === type || (balance !== undefined && balance < startCost(type))

  const onSubmit = form.handleSubmit(async (values) => {
    setFormError(null)
    const body = toCreateCaptureRequest(values)
    try {
      const capture = await create.mutateAsync({
        body,
        idempotencyKey: keyFor(JSON.stringify(body)),
      })
      await navigate(`/capturas/${capture.id}/sessao`, { state: { title: body.title } })
    } catch (error) {
      const code = getProblemDetail(error)?.code
      if (code === INSUFFICIENT_CREDITS) {
        setRejectedFor(values.type)
        return
      }
      if (code === URL_NOT_ALLOWED) {
        form.setError('url', {
          message:
            'Este endereço não pode ser capturado. Use um site público, com http:// ou https://.',
        })
        return
      }
      if (code === CAPTURE_CAPACITY_EXHAUSTED) {
        setFormError(
          'Todas as capturas simultâneas estão em uso. Nada foi cobrado; tente de novo em instantes.',
        )
        return
      }
      setFormError(applyProblemDetailToForm(error, form.setError))
    }
  })

  return (
    <>
      <PageHeader
        title="Iniciar Registro de Conteúdo"
        description="Preencha os dados abaixo para iniciar um novo registro"
      />

      <form onSubmit={onSubmit} noValidate className="flex max-w-5xl flex-col gap-8">
        <FormError message={formError} />

        <div className="grid grid-cols-1 gap-6 md:grid-cols-2">
          <FormTextField
            control={form.control}
            name="title"
            label="Título do Registro"
            placeholder="Insira o título"
            maxLength={CAPTURE_TITLE_MAX_LENGTH}
            description="Aparece na lista e no relatório. Ex.: Anúncio do imóvel da Rua das Flores."
          />
          <FormTextField
            control={form.control}
            name="url"
            label="URL do site"
            type="url"
            inputMode="url"
            autoComplete="off"
            spellCheck={false}
            maxLength={CAPTURE_URL_MAX_LENGTH}
            placeholder="https://"
            className="font-mono"
            description="Endereço completo da página, começando com https://"
          />
        </div>

        <CaptureTypeField control={form.control} />

        <CaptureCostNotice type={type} balance={balance} insufficient={insufficient} />

        <section
          aria-labelledby="como-funciona"
          className="flex flex-col gap-3 rounded-lg border p-5"
        >
          <h2 id="como-funciona" className="text-base font-semibold">
            Como funciona
          </h2>
          <ol className="flex list-decimal flex-col gap-2 pl-5 text-sm text-muted-foreground">
            <li>A página abre num navegador seguro do Veridt.</li>
            {type === 'TELA' ? (
              <li>
                A imagem é tirada sozinha assim que a página abre. Não é preciso fazer mais nada.
              </li>
            ) : (
              <li>
                A gravação começa sozinha. Navegue pelo site dentro desta tela e use{' '}
                <strong className="text-foreground">Parar gravação</strong> quando terminar.
              </li>
            )}
            <li>
              Cada arquivo recebe um hash SHA-256 e o registro ganha um carimbo do tempo. Você é
              avisado por e-mail quando ele estiver concluído.
            </li>
          </ol>
        </section>

        <div className="flex flex-wrap items-center gap-3">
          <Button
            type="submit"
            disabled={insufficient || form.formState.isSubmitting}
            aria-describedby={insufficient ? 'sem-saldo' : undefined}
          >
            {form.formState.isSubmitting
              ? 'Iniciando…'
              : type === 'TELA'
                ? 'Capturar a tela'
                : 'Iniciar gravação'}
          </Button>
          {insufficient && (
            <span id="sem-saldo" className="text-sm text-muted-foreground">
              Disponível quando houver créditos suficientes.
            </span>
          )}
        </div>
      </form>
    </>
  )
}
