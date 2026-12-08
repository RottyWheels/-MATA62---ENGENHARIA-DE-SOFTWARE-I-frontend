import { CheckIcon, CircleAlertIcon } from 'lucide-react'
import { Link, useNavigate } from 'react-router'

import { usePermission } from '@/features/organizations'
import { Button } from '@/shared/components/ui/button'
import { formatNumber } from '@/shared/lib/format'
import { cn } from '@/shared/lib/utils'

import type { Capture } from '../api/types'
import { formatCredits } from '../lib/pricing'
import { describeEnding } from '../lib/reasons'
import { formatDuration } from '../lib/time'

/** Fins em que nada foi salvo e vale tentar de novo com os mesmos dados. */
const RETRYABLE_REASONS = new Set(['PAGINA_NAO_ABRIU', 'SEM_CAPACIDADE'])

type Props = {
  capture: Capture
  /** Título do registro, quando conhecido (vem do formulário ou do registro). */
  title: string | undefined
}

/** Fim da captura: o motivo, o que foi salvo, os créditos e os próximos passos. */
export function CaptureEndedPanel({ capture, title }: Props) {
  const navigate = useNavigate()
  const canCreate = usePermission('CRIAR_REGISTROS')
  const ending = describeEnding(capture)
  const spent = Math.max(0, capture.creditsDebited - capture.creditsRefunded)
  const duration =
    capture.finishedAt &&
    (new Date(capture.finishedAt).getTime() - new Date(capture.startedAt).getTime()) / 1_000
  const retryable = !!capture.reason && RETRYABLE_REASONS.has(capture.reason)
  const Icon = ending.problem ? CircleAlertIcon : CheckIcon

  return (
    <section
      aria-labelledby="fim-da-captura"
      className={cn(
        'flex flex-col gap-5 rounded-lg border p-6',
        ending.problem && 'border-destructive/40',
      )}
    >
      <div className="flex items-start gap-3">
        <span
          aria-hidden
          className={cn(
            'flex size-10 shrink-0 items-center justify-center rounded-full',
            ending.problem
              ? 'bg-destructive/10 text-destructive'
              : 'bg-accent text-accent-foreground',
          )}
        >
          <Icon className="size-5" />
        </span>
        <div className="flex flex-col gap-1">
          <h2 id="fim-da-captura" className="text-lg font-semibold">
            {ending.title}
          </h2>
          <p className="text-sm text-muted-foreground">{ending.description}</p>
        </div>
      </div>

      <dl className="grid grid-cols-2 gap-3 rounded-md bg-muted/60 p-4 text-sm sm:grid-cols-4">
        <div className="flex flex-col gap-0.5">
          <dt className="text-muted-foreground">
            {capture.type === 'TELA' ? 'Imagens' : 'Partes salvas'}
          </dt>
          <dd>{formatNumber(capture.parts)}</dd>
        </div>
        <div className="flex flex-col gap-0.5">
          <dt className="text-muted-foreground">Créditos gastos</dt>
          <dd>{formatCredits(spent)}</dd>
        </div>
        {capture.creditsRefunded > 0 && (
          <div className="flex flex-col gap-0.5">
            <dt className="text-muted-foreground">Estornados</dt>
            <dd>{formatCredits(capture.creditsRefunded)}</dd>
          </div>
        )}
        {capture.type === 'VIDEO' && typeof duration === 'number' && (
          <div className="flex flex-col gap-0.5">
            <dt className="text-muted-foreground">Duração</dt>
            <dd className="font-mono">{formatDuration(duration)}</dd>
          </div>
        )}
      </dl>

      <div className="flex flex-wrap gap-2">
        {capture.parts > 0 && (
          <Button asChild>
            <Link to={`/registros/${capture.recordId}`}>Ver registro</Link>
          </Button>
        )}
        {retryable && canCreate && (
          <Button
            onClick={() =>
              void navigate('/capturas/nova', {
                state: { title, url: capture.url, type: capture.type },
              })
            }
          >
            Tentar de novo
          </Button>
        )}
        {canCreate && (
          <Button asChild variant="secondary">
            <Link to="/capturas/nova">Novo registro</Link>
          </Button>
        )}
      </div>
    </section>
  )
}
