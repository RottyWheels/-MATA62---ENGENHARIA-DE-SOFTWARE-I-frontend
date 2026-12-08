import { isAxiosError } from 'axios'
import { Link, useParams } from 'react-router'

import { usePermission } from '@/features/organizations'
import { PageHeader } from '@/shared/components/page/PageHeader'
import { Button } from '@/shared/components/ui/button'
import { Card, CardContent } from '@/shared/components/ui/card'
import { Skeleton } from '@/shared/components/ui/skeleton'
import { formatCurrency, formatDateTime, formatNumber } from '@/shared/lib/format'

import { usePayment } from '../api/credits'
import type { PaymentMethod } from '../api/types'
import { PaymentSimulation } from '../components/PaymentSimulation'
import { PaymentStatusBadge } from '../components/PaymentStatusBadge'
import { PixDetails } from '../components/PixDetails'
import { isPaymentSimulationEnabled } from '../lib/simulation'

const METHOD_LABEL: Record<PaymentMethod, string> = {
  PIX: 'Pix',
  MERCADO_PAGO: 'Mercado Pago',
}

/** Rótulo da forma de pagamento; um valor novo do backend aparece como veio. */
const methodLabel = (method: string) =>
  Object.hasOwn(METHOD_LABEL, method) ? METHOD_LABEL[method as PaymentMethod] : method

/** O checkout do Mercado Pago é outro site; sem provedor, o backend aponta para esta própria página. */
function externalCheckout(checkoutUrl: string | undefined) {
  if (!checkoutUrl) return undefined
  let url: URL
  try {
    url = new URL(checkoutUrl, window.location.origin)
  } catch {
    return undefined
  }
  // Só http(s) vira link: esquemas como `javascript:`/`data:` têm origin "null" e não podem ser clicáveis.
  if (url.protocol !== 'http:' && url.protocol !== 'https:') return undefined
  return url.origin === window.location.origin ? undefined : url.href
}

/**
 * Status do pagamento (REQ 06–07). Destino do retorno do Mercado Pago e
 * endereço que pode ser reaberto para acompanhar um Pix.
 */
export function PaymentStatusPage() {
  const { pagamentoId } = useParams()
  const { data: payment, isPending, isError, error } = usePayment(pagamentoId)
  const canCreate = usePermission('CRIAR_REGISTROS')
  const canBuy = usePermission('COMPRAR_CREDITOS')
  const pendingCard = payment?.status === 'PENDENTE' && !payment.pix
  const checkout = pendingCard ? externalCheckout(payment.checkoutUrl) : undefined

  return (
    <>
      <PageHeader
        title="Pagamento"
        description="Acompanhe a confirmação da compra de créditos da organização ativa."
      />

      <Card className="max-w-xl">
        <CardContent className="space-y-5">
          {isPending && (
            <div className="space-y-3">
              <Skeleton className="h-5 w-48" />
              <Skeleton className="h-4 w-full" />
              <Skeleton className="h-4 w-2/3" />
            </div>
          )}

          {isError && (
            <p role="alert" className="text-sm">
              {isAxiosError(error) && error.response?.status === 404
                ? 'Pagamento não encontrado.'
                : 'Não foi possível consultar o pagamento. Tente novamente.'}
            </p>
          )}

          {payment && (
            <>
              <PaymentStatusBadge status={payment.status} />
              <dl className="grid grid-cols-2 gap-x-4 gap-y-2 text-sm">
                <dt className="text-muted-foreground">Pacote</dt>
                <dd>{payment.packageName}</dd>
                <dt className="text-muted-foreground">Créditos</dt>
                <dd>{formatNumber(payment.credits)}</dd>
                <dt className="text-muted-foreground">Valor</dt>
                <dd>{formatCurrency(payment.amount)}</dd>
                <dt className="text-muted-foreground">Forma de pagamento</dt>
                <dd>{methodLabel(payment.method)}</dd>
                <dt className="text-muted-foreground">Criado em</dt>
                <dd>{formatDateTime(payment.createdAt)}</dd>
                {payment.decidedAt && (
                  <>
                    <dt className="text-muted-foreground">
                      {payment.status === 'RECUSADO' ? 'Recusado em' : 'Aprovado em'}
                    </dt>
                    <dd>{formatDateTime(payment.decidedAt)}</dd>
                  </>
                )}
                {pendingCard && payment.expiresAt && (
                  <>
                    <dt className="text-muted-foreground">Pagar até</dt>
                    <dd>{formatDateTime(payment.expiresAt)}</dd>
                  </>
                )}
              </dl>

              {pendingCard && (
                <p className="text-sm">
                  Se o cartão for recusado, você pode tentar outro no mesmo pedido
                  {payment.expiresAt ? ` até ${formatDateTime(payment.expiresAt)}` : ''}. Depois do
                  prazo, o pedido expira sem cobrança.
                </p>
              )}

              {payment.status === 'PENDENTE' && payment.pix && (
                <PixDetails payment={payment} pix={payment.pix} />
              )}
              {payment.status === 'PENDENTE' &&
                import.meta.env.DEV &&
                isPaymentSimulationEnabled() && <PaymentSimulation paymentId={payment.id} />}
              {payment.status === 'APROVADO' && (
                <p className="text-sm">
                  Os créditos já foram adicionados ao saldo da organização ativa. Você também
                  receberá a confirmação por e-mail.
                </p>
              )}
            </>
          )}

          <div className="flex flex-wrap gap-2">
            {checkout && (
              <Button asChild>
                <a href={checkout}>Continuar pagamento</a>
              </Button>
            )}
            {payment?.status === 'APROVADO' && canCreate && (
              <Button asChild>
                <Link to="/capturas/nova">Novo registro</Link>
              </Button>
            )}
            {(payment?.status === 'RECUSADO' || payment?.status === 'EXPIRADO') && canBuy && (
              <Button asChild>
                <Link to="/creditos">Tentar novamente</Link>
              </Button>
            )}
            <Button asChild variant="outline">
              <Link to="/creditos">Voltar para créditos</Link>
            </Button>
          </div>
        </CardContent>
      </Card>
    </>
  )
}
