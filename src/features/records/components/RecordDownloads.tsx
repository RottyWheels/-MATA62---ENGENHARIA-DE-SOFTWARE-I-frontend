import { useMutation, useQueryClient } from '@tanstack/react-query'
import { DownloadIcon, FileTextIcon, ShieldAlertIcon } from 'lucide-react'
import { toast } from 'sonner'

import { usePermission } from '@/features/organizations'
import { getErrorMessage, getProblemDetail } from '@/shared/api/problem-detail'
import { Alert, AlertDescription, AlertTitle } from '@/shared/components/ui/alert'
import { Button } from '@/shared/components/ui/button'
import { saveBlob } from '@/shared/lib/download'

import {
  getRecordExport,
  getRecordQueryKey,
  getRecordReport,
  INTEGRITY_VIOLATION,
  isRecordPending,
  REPORT_PENDING,
} from '../api/records'
import type { RecordDetails } from '../api/types'

const fileBase = (record: RecordDetails) => `registro-${String(record.number).padStart(6, '0')}`

/** Texto sob "Gerar relatório", conforme a ancoragem. */
function reportHint(record: RecordDetails) {
  if (record.anchoring === 'ANCORADA') {
    return 'PDF com os dados do registro, os hashes e o carimbo do tempo.'
  }
  if (isRecordPending(record.status)) return 'Disponível quando o registro terminar e for ancorado.'
  if (record.anchoring === 'PENDENTE') {
    return 'Disponível depois da ancoragem (carimbo do tempo), que costuma levar poucos minutos.'
  }
  return 'Este registro não tem relatório: não há arquivos ancorados.'
}

/** Ações do painel de detalhes: relatório em PDF (REQ 14) e ZIP (REQ 15). */
export function RecordDownloads({ record }: { record: RecordDetails }) {
  const canExport = usePermission('EXPORTAR_REGISTROS')
  const queryClient = useQueryClient()
  const ready = !isRecordPending(record.status)
  const anchored = record.anchoring === 'ANCORADA'

  const onError = (title: string) => (error: unknown) => {
    const code = getProblemDetail(error)?.code
    // Integridade vira o alerta fixo abaixo; a permissão já tem o aviso global.
    if (code === INTEGRITY_VIOLATION || code === 'PERMISSAO_NEGADA') return
    if (code === REPORT_PENDING) {
      toast.info('Relatório ainda não disponível', {
        description: 'O registro ainda não foi ancorado. Tente de novo em instantes.',
      })
      // A tela achava que estava ancorado: recarrega o estado da ancoragem.
      void queryClient.invalidateQueries({ queryKey: getRecordQueryKey(record.id) })
      return
    }
    toast.error(title, { description: getErrorMessage(error) })
  }

  const exportZip = useMutation({
    mutationFn: () => getRecordExport(record.id),
    onSuccess: ({ blob, filename }) => saveBlob(blob, filename ?? `${fileBase(record)}.zip`),
    onError: onError('Não foi possível baixar o arquivo'),
  })
  const report = useMutation({
    mutationFn: () => getRecordReport(record.id),
    onSuccess: ({ blob, filename }) =>
      saveBlob(blob, filename ?? `${fileBase(record)}-relatorio.pdf`),
    onError: onError('Não foi possível baixar o relatório'),
  })

  const violated = [exportZip.error, report.error].some(
    (error) => getProblemDetail(error)?.code === INTEGRITY_VIOLATION,
  )

  return (
    <div className="flex flex-col gap-2">
      {violated && (
        <Alert variant="destructive">
          <ShieldAlertIcon />
          <AlertTitle>Integridade violada</AlertTitle>
          <AlertDescription>
            Um arquivo deste registro não confere com o hash registrado e o download foi bloqueado.
            Não use este registro como prova e avise o administrador.
          </AlertDescription>
        </Alert>
      )}
      {canExport && (
        <>
          <Button
            disabled={!anchored || violated || report.isPending}
            aria-describedby="relatorio-info"
            onClick={() => report.mutate()}
          >
            <FileTextIcon aria-hidden />
            {report.isPending ? 'Baixando…' : 'Gerar relatório'}
          </Button>
          <p id="relatorio-info" className="text-center text-xs text-muted-foreground">
            {reportHint(record)}
          </p>
          <Button
            variant="outline"
            disabled={!ready || violated || exportZip.isPending}
            aria-describedby="exportacao-info"
            onClick={() => exportZip.mutate()}
          >
            <DownloadIcon aria-hidden />
            {exportZip.isPending ? 'Baixando…' : 'Exportar ZIP'}
          </Button>
          <p id="exportacao-info" className="text-center text-xs text-muted-foreground">
            {!ready
              ? 'Disponível quando o registro terminar.'
              : anchored
                ? 'O arquivo .zip traz os arquivos, o manifesto, os hashes, o relatório e as provas da ancoragem.'
                : 'Antes da ancoragem, o .zip traz os arquivos, o manifesto e os hashes, mas não o relatório nem as provas. Baixe de novo depois de ancorado.'}
          </p>
        </>
      )}
    </div>
  )
}
