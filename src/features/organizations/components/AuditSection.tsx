import { CircleAlertIcon, DownloadIcon, ShieldCheckIcon, ShieldXIcon } from 'lucide-react'
import { useState } from 'react'
import { toast } from 'sonner'

import { getErrorMessage } from '@/shared/api/problem-detail'
import { Alert, AlertDescription, AlertTitle } from '@/shared/components/ui/alert'
import { Button } from '@/shared/components/ui/button'
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from '@/shared/components/ui/card'
import { saveBlob } from '@/shared/lib/download'
import { formatDateTime } from '@/shared/lib/format'

import { useExportAudit, useVerifyAudit } from '../api/management'

/** Motivos do primeiro elo quebrado (`AuditChainVerifier.Reason` do backend). */
const BREAK_REASON: Record<string, string> = {
  SEQ_AUSENTE: 'falta uma posição: um evento foi apagado ou inserido por fora',
  ELO_ANTERIOR_DIVERGENTE: 'o elo não aponta para o evento anterior',
  HASH_DIVERGENTE: 'o conteúdo do evento não confere com o hash dele',
  LEGADO_DIVERGENTE: 'um evento antigo foi alterado, apagado ou inserido',
  CABECA_DIVERGENTE: 'a cabeça da cadeia não aponta para o último evento',
  GENESE_SEM_ELO: 'o início da cadeia não se liga à cadeia da instalação',
}

const describeReason = (reason: string | null) =>
  (reason && BREAK_REASON[reason]) || reason || 'motivo não informado'

/** Verificação da cadeia de hashes da auditoria e exportação em NDJSON (só administrador). */
export function AuditSection() {
  const verify = useVerifyAudit()
  const exportAudit = useExportAudit()
  const [checkedAt, setCheckedAt] = useState<Date | null>(null)
  const result = verify.data

  const runVerification = () =>
    verify.mutate(undefined, { onSuccess: () => setCheckedAt(new Date()) })

  const download = () =>
    exportAudit.mutate(undefined, {
      onSuccess: ({ blob, filename }) => saveBlob(blob, filename),
      onError: (error) =>
        toast.error('Não foi possível exportar a auditoria', {
          description: getErrorMessage(error),
        }),
    })

  return (
    <Card>
      <CardHeader>
        <CardTitle>
          <h2>Auditoria</h2>
        </CardTitle>
        <CardDescription>
          Cada ação da organização fica numa cadeia de hashes: alterar ou apagar um evento quebra a
          cadeia. A exportação traz um evento por linha (NDJSON), sem IP nem navegador.
        </CardDescription>
      </CardHeader>
      <CardContent className="space-y-4">
        <div className="flex flex-wrap gap-2">
          <Button onClick={runVerification} disabled={verify.isPending}>
            <ShieldCheckIcon aria-hidden />
            {verify.isPending ? 'Verificando…' : 'Verificar integridade'}
          </Button>
          <Button variant="outline" onClick={download} disabled={exportAudit.isPending}>
            <DownloadIcon aria-hidden />
            {exportAudit.isPending ? 'Exportando…' : 'Exportar (NDJSON)'}
          </Button>
        </div>

        <div aria-live="polite">
          {verify.isError && (
            <Alert variant="destructive">
              <CircleAlertIcon />
              <AlertTitle>Não foi possível verificar</AlertTitle>
              <AlertDescription>{getErrorMessage(verify.error)}</AlertDescription>
            </Alert>
          )}
          {result?.valid && (
            <Alert>
              <ShieldCheckIcon />
              <AlertTitle>Cadeia íntegra</AlertTitle>
              <AlertDescription>
                Nenhum evento foi alterado ou apagado.
                {checkedAt && ` Verificado em ${formatDateTime(checkedAt)}.`}
              </AlertDescription>
            </Alert>
          )}
          {result && !result.valid && (
            <Alert variant="destructive">
              <ShieldXIcon />
              <AlertTitle>Cadeia quebrada</AlertTitle>
              <AlertDescription>
                O primeiro problema está no evento {result.seq ?? '?'}:{' '}
                {describeReason(result.reason)}. A falha foi registrada na auditoria.
              </AlertDescription>
            </Alert>
          )}
        </div>
      </CardContent>
    </Card>
  )
}
