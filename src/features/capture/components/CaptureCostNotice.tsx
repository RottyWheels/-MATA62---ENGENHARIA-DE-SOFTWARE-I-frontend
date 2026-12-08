import { InfoIcon, TriangleAlertIcon } from 'lucide-react'
import { Link } from 'react-router'

import { usePermission } from '@/features/organizations'
import { Alert, AlertDescription, AlertTitle } from '@/shared/components/ui/alert'
import { Button } from '@/shared/components/ui/button'

import { CAPTURE_PRICING, describeCost, formatCredits, startCost } from '../lib/pricing'
import type { CaptureType } from '../types'

type Props = {
  type: CaptureType
  /** Saldo da organização ativa; `undefined` quando a consulta não respondeu. */
  balance: number | undefined
  /** O saldo não cobre o início (pelo saldo conhecido ou por um 402 do backend). */
  insufficient: boolean
}

/** Custo da captura escolhida e saldo, antes de iniciar. */
export function CaptureCostNotice({ type, balance, insufficient }: Props) {
  const canBuy = usePermission('COMPRAR_CREDITOS')
  const needed = startCost(type)

  if (insufficient) {
    return (
      <Alert className="border-amber-300 bg-amber-50 text-amber-900">
        <TriangleAlertIcon />
        <AlertTitle>Você não tem créditos suficientes</AlertTitle>
        <AlertDescription className="flex flex-col items-start gap-3 text-amber-900 sm:flex-row sm:items-center sm:justify-between">
          <span>
            {`Para iniciar ${type === 'TELA' ? 'a captura de tela' : 'a gravação'} são necessários ${formatCredits(needed)}`}
            {balance !== undefined &&
              ` e o saldo da organização ativa é de ${formatCredits(balance)}`}
            {'. '}
            {canBuy
              ? 'Compre um pacote para continuar; os dados preenchidos ficam nesta tela.'
              : 'Peça a um administrador da organização para comprar créditos.'}
          </span>
          {canBuy && (
            <Button asChild size="sm">
              <Link to="/creditos">Comprar créditos</Link>
            </Button>
          )}
        </AlertDescription>
      </Alert>
    )
  }

  return (
    <section
      aria-label="Custo do registro"
      className="flex items-start gap-3 rounded-lg bg-accent p-4 text-accent-foreground"
    >
      <InfoIcon aria-hidden className="mt-0.5 size-5 shrink-0" />
      <div className="flex flex-col gap-1 text-sm">
        <p className="font-semibold">
          {type === 'TELA'
            ? `A captura de tela consome ${describeCost('TELA')}`
            : `A gravação consome ${describeCost('VIDEO')}`}
        </p>
        <p>
          {balance !== undefined && `O saldo da organização ativa é de ${formatCredits(balance)}. `}
          {type === 'TELA'
            ? 'O crédito sai ao iniciar e volta se a página não abrir.'
            : `Cada bloco é cobrado no início, inclusive o primeiro. Se o saldo acabar, a gravação termina com o que já foi gravado. Duração máxima: ${CAPTURE_PRICING.maxVideoMinutes / 60} hora.`}
        </p>
      </div>
    </section>
  )
}
