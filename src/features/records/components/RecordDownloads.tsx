import { useMutation } from '@tanstack/react-query'
import { DownloadIcon, FileTextIcon, ShieldAlertIcon } from 'lucide-react'
import { toast } from 'sonner'

import { usePermission } from '@/features/organizations'
import { getErrorMessage, getProblemDetail } from '@/shared/api/problem-detail'
import { Alert, AlertDescription, AlertTitle } from '@/shared/components/ui/alert'
import { Button } from '@/shared/components/ui/button'
import { saveBlob } from '@/shared/lib/download'

import { getRecordExport, isRecordPending } from '../api/records'
import type { RecordDetails } from '../api/types'

const INTEGRITY_VIOLATION = 'INTEGRIDADE_VIOLADA'

/** Ações do painel de detalhes: relatório (ainda sem rota) e ZIP (REQ 15). */
export function RecordDownloads({ record }: { record: RecordDetails }) {
  const canExport = usePermission('EXPORTAR_REGISTROS')
  const ready = !isRecordPending(record.status)

  const download = useMutation({
    mutationFn: () => getRecordExport(record.id),
    onSuccess: ({ blob, filename }) =>
      saveBlob(blob, filename ?? `registro-${String(record.number).padStart(6, '0')}.zip`),
    onError: (error) => {
      const code = getProblemDetail(error)?.code
      // Integridade vira o alerta fixo abaixo; a permissão já tem o aviso global.
      if (code === INTEGRITY_VIOLATION || code === 'PERMISSAO_NEGADA') return
      toast.error('Não foi possível baixar o arquivo', { description: getErrorMessage(error) })
    },
  })
  const violated = getProblemDetail(download.error)?.code === INTEGRITY_VIOLATION

  return (
    <div className="flex flex-col gap-2">
      {violated && (
        <Alert variant="destructive">
          <ShieldAlertIcon />
          <AlertTitle>Integridade violada</AlertTitle>
          <AlertDescription>
            Um arquivo deste registro não confere com o hash registrado e a exportação foi
            bloqueada. Não use este registro como prova e avise o administrador.
          </AlertDescription>
        </Alert>
      )}
      <Button disabled aria-describedby="relatorio-em-breve">
        <FileTextIcon aria-hidden />
        Gerar relatório
      </Button>
      <p id="relatorio-em-breve" className="text-center text-xs text-muted-foreground">
        Relatório em breve.
      </p>
      {canExport && (
        <>
          <Button
            variant="outline"
            disabled={!ready || violated || download.isPending}
            aria-describedby="exportacao-info"
            onClick={() => download.mutate()}
          >
            <DownloadIcon aria-hidden />
            {download.isPending ? 'Baixando…' : 'Exportar ZIP'}
          </Button>
          <p id="exportacao-info" className="text-center text-xs text-muted-foreground">
            {ready
              ? 'O arquivo .zip traz os arquivos capturados, o manifesto e os hashes.'
              : 'Disponível quando o registro terminar.'}
          </p>
        </>
      )}
    </div>
  )
}
