import { CircleAlertIcon, ReceiptTextIcon } from 'lucide-react'
import { useCallback, useMemo } from 'react'
import { Link, useSearchParams } from 'react-router'

import { Pagination } from '@/shared/components/Pagination'
import { PageHeader } from '@/shared/components/page/PageHeader'
import { Alert, AlertDescription, AlertTitle } from '@/shared/components/ui/alert'
import { Button } from '@/shared/components/ui/button'
import { Skeleton } from '@/shared/components/ui/skeleton'
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '@/shared/components/ui/table'
import { formatCurrency, formatDateTime, formatNumber } from '@/shared/lib/format'

import { usePayments } from '../api/credits'
import type { PaymentMethod } from '../api/types'
import { PaymentStatusBadge } from '../components/PaymentStatusBadge'

const PAGE_SIZE = 10

const METHOD_LABEL: Record<PaymentMethod, string> = {
  PIX: 'Pix',
  MERCADO_PAGO: 'Mercado Pago',
}

const methodLabel = (method: string) =>
  Object.hasOwn(METHOD_LABEL, method) ? METHOD_LABEL[method as PaymentMethod] : method

/** `/creditos/historico`: a lista de compras de créditos da organização ativa, da mais recente. */
export function PaymentsHistoryPage() {
  const [searchParams, setSearchParams] = useSearchParams()

  // A URL usa páginas a partir de 1 (como as outras listas); a API, a partir de 0.
  const pagina = Math.max(1, Number(searchParams.get('pagina')) || 1)
  const params = useMemo(() => ({ page: pagina - 1, size: PAGE_SIZE }), [pagina])
  const payments = usePayments(params)

  const goToPage = useCallback(
    (next: number) => {
      const search = new URLSearchParams(searchParams)
      if (next <= 1) search.delete('pagina')
      else search.set('pagina', String(next))
      setSearchParams(search)
      window.scrollTo({ top: 0 })
    },
    [searchParams, setSearchParams],
  )

  const page = payments.data

  return (
    <>
      <PageHeader
        title="Histórico de Compras"
        description="Compras de créditos da organização ativa."
        actions={
          <Button asChild variant="outline">
            <Link to="/creditos">Comprar créditos</Link>
          </Button>
        }
      />

      {payments.isError ? (
        <Alert variant="destructive">
          <CircleAlertIcon />
          <AlertTitle>Não foi possível carregar o histórico</AlertTitle>
          <AlertDescription className="flex flex-col items-start gap-3">
            Verifique sua conexão e tente de novo.
            <Button variant="outline" size="sm" onClick={() => void payments.refetch()}>
              Tentar novamente
            </Button>
          </AlertDescription>
        </Alert>
      ) : payments.isPending ? (
        <HistorySkeleton />
      ) : page && page.totalElements === 0 ? (
        <div className="mx-auto flex max-w-md flex-col items-center gap-3 py-10 text-center">
          <span
            aria-hidden
            className="flex size-12 items-center justify-center rounded-full bg-accent text-accent-foreground"
          >
            <ReceiptTextIcon className="size-6" />
          </span>
          <p className="text-base font-semibold text-foreground">
            A organização ativa ainda não tem compras
          </p>
          <p className="text-sm text-muted-foreground">
            As compras de créditos aparecem aqui, com o pacote, o valor e o status de cada uma.
          </p>
          <Button asChild className="mt-1">
            <Link to="/creditos">Comprar créditos</Link>
          </Button>
        </div>
      ) : (
        page && (
          <>
            <div className="overflow-hidden rounded-lg border">
              <Table>
                <TableHeader>
                  <TableRow>
                    <TableHead>Data</TableHead>
                    <TableHead>Pacote</TableHead>
                    <TableHead>Método</TableHead>
                    <TableHead className="text-right">Créditos</TableHead>
                    <TableHead className="text-right">Valor</TableHead>
                    <TableHead>Status</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {page.items.map((payment) => (
                    <TableRow key={payment.id}>
                      <TableCell className="whitespace-nowrap">
                        {formatDateTime(payment.createdAt)}
                      </TableCell>
                      <TableCell className="font-medium text-foreground">
                        {payment.packageName}
                      </TableCell>
                      <TableCell>{methodLabel(payment.method)}</TableCell>
                      <TableCell className="text-right tabular-nums">
                        {formatNumber(payment.credits)}
                      </TableCell>
                      <TableCell className="text-right tabular-nums">
                        {formatCurrency(payment.amount)}
                      </TableCell>
                      <TableCell>
                        <PaymentStatusBadge status={payment.status} />
                      </TableCell>
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
            </div>
            <Pagination
              page={page.page + 1}
              totalPages={page.totalPages}
              pageSize={page.size}
              totalElements={page.totalElements}
              onPageChange={goToPage}
              itemLabel={{ one: 'compra', other: 'compras' }}
            />
          </>
        )
      )}
    </>
  )
}

function HistorySkeleton() {
  return (
    <div className="space-y-3">
      {Array.from({ length: 5 }, (_, i) => (
        <Skeleton key={i} className="h-12 w-full" />
      ))}
    </div>
  )
}
