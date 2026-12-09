import { zodResolver } from '@hookform/resolvers/zod'
import { useQueryClient } from '@tanstack/react-query'
import { useEffect, useRef, useState, type ReactNode } from 'react'
import { Controller, useForm } from 'react-hook-form'
import { Link, useNavigate, useParams } from 'react-router'

import { useMe } from '@/features/auth'
import { usePermission } from '@/features/organizations'
import { applyProblemDetailToForm, getProblemDetail } from '@/shared/api/problem-detail'
import { FormError } from '@/shared/components/form/FormError'
import { FormTextField } from '@/shared/components/form/FormTextField'
import { PageHeader } from '@/shared/components/page/PageHeader'
import { Button } from '@/shared/components/ui/button'
import { Field, FieldError, FieldLabel } from '@/shared/components/ui/field'
import { Skeleton } from '@/shared/components/ui/skeleton'
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/shared/components/ui/select'
import { formatCredits } from '@/shared/lib/format'
import { CEP_MASK, CPF_MASK, parseHttpUrl, PHONE_MASKS, UFS } from '@/shared/lib/validators'

import {
  getCreditsModeQueryKey,
  getPackagesQueryKey,
  PAYMENT_UNAVAILABLE,
  PURCHASE_UNAVAILABLE,
  useBalance,
  useCreditsModeQuery,
  usePackages,
  usePurchase,
} from '../api/credits'
import type { CreditPackageId, Payment, PaymentMethod, PurchaseRequest } from '../api/types'
import { ContractCredits } from '../components/ContractCredits'
import { PackageCards } from '../components/PackageCards'
import { PixDialog } from '../components/PixDialog'
import {
  purchaseDefaultValues,
  purchaseSchema,
  toPurchaseRequest,
  type PurchaseFormValues,
} from '../schemas/purchase'

const PACKAGE_IDS: CreditPackageId[] = ['BASICO', 'MEDIO', 'PREMIUM']

function Section({ title, children }: { title: string; children: ReactNode }) {
  return (
    <section className="space-y-4">
      <h2 className="text-sm font-medium text-muted-foreground">{title}</h2>
      {children}
    </section>
  )
}

/**
 * `/creditos` e `/creditos/checkout/:pacoteId`: a compra ou, numa instalação por contrato, o
 * saldo e as concessões do administrador.
 */
export function PurchasePage() {
  const mode = useCreditsModeQuery()
  if (mode.isError) {
    return (
      <div role="alert" className="flex flex-col items-start gap-3">
        <p className="font-medium">Não foi possível carregar os créditos.</p>
        <p className="text-sm text-muted-foreground">Verifique sua conexão e tente novamente.</p>
        <Button variant="outline" onClick={() => void mode.refetch()}>
          Tentar novamente
        </Button>
      </div>
    )
  }
  if (mode.data === undefined) {
    return (
      <div className="space-y-4" aria-label="Carregando créditos">
        <Skeleton className="h-9 w-64" />
        <Skeleton className="h-40 w-full" />
      </div>
    )
  }
  return mode.data === 'CONTRATO' ? <ContractCredits /> : <PurchaseForm />
}

/**
 * Compra de créditos (REQ 05–06, Figma "Compra Créditos"): escolha do pacote,
 * dados de faturamento e pagamento com Pix (QR Code) ou Mercado Pago.
 */
function PurchaseForm() {
  const navigate = useNavigate()
  const { pacoteId } = useParams()
  const initialPackage = PACKAGE_IDS.find((id) => id === pacoteId?.toUpperCase())
  const { data: me } = useMe()
  const balance = useBalance()
  const queryClient = useQueryClient()
  const packages = usePackages()
  const purchase = usePurchase()
  const canBuy = usePermission('COMPRAR_CREDITOS')
  const [formError, setFormError] = useState<string | null>(null)
  const [pixPayment, setPixPayment] = useState<Payment | null>(null)
  const [pendingMethod, setPendingMethod] = useState<PaymentMethod | null>(null)
  // Uma chave por pedido: repetir o mesmo envio (ex.: depois de uma falha de rede) não duplica
  // o pagamento. O backend devolve o pedido antigo para a mesma chave mesmo que o corpo mude,
  // então um pedido diferente (outro pacote, método ou faturamento) ganha uma chave nova.
  const attempt = useRef<{ key: string; body: string } | null>(null)
  const keyFor = (request: PurchaseRequest) => {
    const body = JSON.stringify(request)
    if (attempt.current?.body !== body) attempt.current = { key: crypto.randomUUID(), body }
    return attempt.current.key
  }

  const form = useForm<PurchaseFormValues>({
    resolver: zodResolver(purchaseSchema),
    defaultValues: purchaseDefaultValues(me, initialPackage),
  })

  // Nome e e-mail vêm da conta (Figma: campos bloqueados). O CPF é digitado:
  // o backend não o devolve em `GET /api/me`, por segurança.
  useEffect(() => {
    if (!me) return
    form.setValue('fullName', me.fullName)
    form.setValue('email', me.email)
  }, [me, form])

  const pay = (method: PaymentMethod) =>
    form.handleSubmit(async (values) => {
      setFormError(null)
      setPendingMethod(method)
      try {
        const body = toPurchaseRequest(purchaseSchema.parse(values), method)
        // 201 (pedido novo) e 200 (mesma chave, mesmo pedido) são sucesso.
        const payment = await purchase.mutateAsync({ body, idempotencyKey: keyFor(body) })
        attempt.current = null
        if (method === 'PIX') {
          setPixPayment(payment)
        } else if (payment.checkoutUrl) {
          // Só http(s): um `javascript:` aqui seria executado pelo `location.assign`.
          const checkout = parseHttpUrl(payment.checkoutUrl, window.location.origin)
          if (!checkout) {
            setFormError('O endereço de pagamento recebido é inválido. Nada foi cobrado.')
          } else if (checkout.origin === window.location.origin) {
            // Sem provedor, o backend aponta para a própria página de status: navega sem recarregar.
            await navigate(`${checkout.pathname}${checkout.search}${checkout.hash}`)
          } else {
            // Checkout Pro do Mercado Pago (site externo); volta para /creditos/pagamento/:id.
            window.location.assign(checkout.href)
          }
        }
      } catch (error) {
        // 503: o provedor não respondeu e nada foi cobrado. A chave fica guardada, então
        // tentar de novo com os mesmos dados repete o mesmo pedido, sem duplicar.
        if (getProblemDetail(error)?.code === PAYMENT_UNAVAILABLE) {
          setFormError(
            'O provedor de pagamento não respondeu e nada foi cobrado. Tente de novo em instantes: o mesmo pedido é reaproveitado, sem cobrança em dobro.',
          )
          return
        }
        // 422: a instalação passou a ser por contrato. Consultar as concessões troca a tela.
        if (getProblemDetail(error)?.code === PURCHASE_UNAVAILABLE) {
          setFormError(
            'Esta instalação não vende créditos: eles são concedidos pelo administrador.',
          )
          void queryClient.invalidateQueries({ queryKey: getCreditsModeQueryKey() })
          return
        }
        // 422: o pacote foi desativado ou não existe mais. Recarrega a lista de pacotes.
        if (getProblemDetail(error)?.code === 'PACOTE_INDISPONIVEL') {
          void queryClient.invalidateQueries({ queryKey: getPackagesQueryKey() })
        }
        setFormError(
          applyProblemDetailToForm(error, form.setError, {
            codeMap: { PACOTE_INDISPONIVEL: 'packageId' },
            fieldMap: {
              'billing.fullName': 'fullName',
              'billing.email': 'email',
              'billing.cpf': 'cpf',
              'billing.phone': 'phone',
              'billing.cep': 'cep',
              'billing.street': 'street',
              'billing.number': 'number',
              'billing.complement': 'complement',
              'billing.neighborhood': 'neighborhood',
              'billing.city': 'city',
              'billing.state': 'state',
            },
          }),
        )
      } finally {
        setPendingMethod(null)
      }
    })

  const submitting = form.formState.isSubmitting

  return (
    <>
      <PageHeader
        title="Compra de Créditos"
        description={`Saldo de créditos da organização ativa: ${formatCredits(balance.data?.balance)}`}
        actions={
          <Button asChild variant="outline">
            <Link to="/creditos/historico">Histórico de compras</Link>
          </Button>
        }
      />

      <form noValidate onSubmit={(event) => event.preventDefault()} className="space-y-8">
        <FormError message={formError} />

        <Section title="Escolha um pacote">
          <Controller
            control={form.control}
            name="packageId"
            render={({ field, fieldState }) => (
              <div className="space-y-2">
                <PackageCards
                  packages={packages.data}
                  isLoading={packages.isPending}
                  value={field.value}
                  onChange={(id) => field.onChange(id)}
                  invalid={fieldState.invalid}
                  describedBy={fieldState.error ? 'pacote-erro' : undefined}
                />
                <FieldError id="pacote-erro" errors={[fieldState.error]} />
              </div>
            )}
          />
          {packages.isError && (
            <FormError message="Não foi possível carregar os pacotes. Recarregue a página." />
          )}
          {packages.data?.length === 0 && (
            <p className="text-sm text-muted-foreground">Nenhum pacote à venda no momento.</p>
          )}
        </Section>

        <Section title="Dados de Faturamento">
          <div className="grid gap-x-4 gap-y-5 md:grid-cols-3">
            <FormTextField
              control={form.control}
              name="fullName"
              label="Nome completo"
              readOnly
              className="bg-muted text-muted-foreground"
            />
            <FormTextField
              control={form.control}
              name="email"
              label="E-mail"
              type="email"
              readOnly
              className="bg-muted text-muted-foreground"
            />
            <FormTextField
              control={form.control}
              name="cpf"
              label="CPF"
              mask={CPF_MASK}
              inputMode="numeric"
              placeholder="000.000.000-00"
            />
            <FormTextField
              control={form.control}
              name="phone"
              label="Telefone"
              mask={PHONE_MASKS}
              inputMode="tel"
              autoComplete="tel-national"
              placeholder="Insira seu telefone"
            />
            <FormTextField
              control={form.control}
              name="cep"
              label="CEP"
              mask={CEP_MASK}
              inputMode="numeric"
              autoComplete="postal-code"
              placeholder="Insira seu CEP"
            />
            <FormTextField
              control={form.control}
              name="street"
              label="Endereço"
              autoComplete="address-line1"
              placeholder="Insira o endereço"
            />
            <FormTextField
              control={form.control}
              name="number"
              label="Número"
              placeholder="Insira o número"
            />
            <FormTextField
              control={form.control}
              name="complement"
              label="Complemento"
              autoComplete="address-line2"
              placeholder="Insira o complemento"
            />
            <FormTextField
              control={form.control}
              name="neighborhood"
              label="Bairro"
              placeholder="Insira o Bairro"
            />
            <FormTextField
              control={form.control}
              name="city"
              label="Cidade"
              autoComplete="address-level2"
              placeholder="Insira a Cidade"
            />
            <Controller
              control={form.control}
              name="state"
              render={({ field, fieldState }) => (
                <Field data-invalid={fieldState.invalid || undefined}>
                  <FieldLabel htmlFor="campo-state">Estado</FieldLabel>
                  <Select name={field.name} value={field.value} onValueChange={field.onChange}>
                    <SelectTrigger
                      id="campo-state"
                      ref={field.ref}
                      onBlur={field.onBlur}
                      aria-invalid={fieldState.invalid || undefined}
                      aria-describedby={fieldState.error ? 'campo-state-erro' : undefined}
                      className="w-full"
                    >
                      <SelectValue placeholder="Selecione o estado" />
                    </SelectTrigger>
                    <SelectContent>
                      {UFS.map((uf) => (
                        <SelectItem key={uf.sigla} value={uf.sigla}>
                          {uf.nome} ({uf.sigla})
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                  <FieldError id="campo-state-erro" errors={[fieldState.error]} />
                </Field>
              )}
            />
          </div>
        </Section>

        <Section title="Formas de Pagamento">
          {!canBuy && (
            <p id="sem-permissao-compra" className="text-sm text-muted-foreground">
              Seu papel na organização ativa não permite comprar créditos.
            </p>
          )}
          <div className="flex flex-wrap gap-3">
            <Button
              type="button"
              disabled={submitting || !canBuy}
              onClick={(e) => void pay('PIX')(e)}
            >
              {pendingMethod === 'PIX' ? 'Gerando Pix…' : 'Pagar com PIX'}
            </Button>
            <Button
              type="button"
              variant="secondary"
              disabled={submitting || !canBuy}
              onClick={(e) => void pay('MERCADO_PAGO')(e)}
            >
              {pendingMethod === 'MERCADO_PAGO' ? 'Redirecionando…' : 'Pagar com Mercado Pago'}
            </Button>
          </div>
        </Section>
      </form>

      <PixDialog payment={pixPayment} onOpenChange={(open) => !open && setPixPayment(null)} />
    </>
  )
}
