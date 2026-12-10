import { isAxiosError } from 'axios'
import { CircleAlertIcon, LoaderCircleIcon, SquareIcon, WifiOffIcon } from 'lucide-react'
import { useEffect, useRef, useState, type ReactNode } from 'react'
import { Link, useLocation, useNavigate, useParams } from 'react-router'
import { toast } from 'sonner'

import { useRecord } from '@/features/records'
import { getErrorMessage } from '@/shared/api/problem-detail'
import { PageHeader } from '@/shared/components/page/PageHeader'
import { Alert, AlertDescription, AlertTitle } from '@/shared/components/ui/alert'
import { Button } from '@/shared/components/ui/button'
import { Input } from '@/shared/components/ui/input'
import { Label } from '@/shared/components/ui/label'
import { Skeleton } from '@/shared/components/ui/skeleton'
import { formatNumber } from '@/shared/lib/format'

import {
  useCapture,
  useRefreshAfterCapture,
  useRefreshEndedCapture,
  useStopCapture,
} from '../api/capture'
import type { Capture } from '../api/types'
import { CaptureEndedPanel } from '../components/CaptureEndedPanel'
import { RecordingBadge } from '../components/RecordingBadge'
import { RemoteBrowserView } from '../components/RemoteBrowserView'
import { useCaptureSocket } from '../hooks/useCaptureSocket'
import { CAPTURE_PRICING, formatCredits } from '../lib/pricing'
import { describeEnding } from '../lib/reasons'
import { isFinalCaptureState } from '../types'

function readTitle(state: unknown) {
  if (typeof state !== 'object' || state === null || !('title' in state)) return undefined
  return typeof state.title === 'string' ? state.title : undefined
}

/**
 * Captura em andamento (REQ 09–11). O endereço `/capturas/:id/sessao` permite voltar à
 * captura ao recarregar a página.
 */
export function CaptureSessionPage() {
  const { id } = useParams()
  // Outra captura na mesma rota remonta tudo (WebSocket, quadro, estado local).
  return <CaptureSession key={id} id={id} />
}

function CaptureSession({ id }: { id: string | undefined }) {
  const capture = useCapture(id)
  const location = useLocation()
  // O título não vem no estado da captura: vem do formulário ou, ao recarregar, do registro.
  const formTitle = readTitle(location.state)
  const record = useRecord(formTitle ? undefined : capture.data?.recordId, { poll: false })
  const title = formTitle ?? record.data?.title
  const navigate = useNavigate()
  const refreshAfterEnd = useRefreshAfterCapture()
  const sawRunning = useRef(false)
  const handledEnd = useRef(false)
  const state = capture.data?.state

  // Fim acompanhado nesta página: atualiza saldo e registros e, na tela, abre o registro.
  useEffect(() => {
    if (!state || !capture.data) return
    if (!isFinalCaptureState(state)) {
      sawRunning.current = true
      return
    }
    if (!sawRunning.current || handledEnd.current) return
    handledEnd.current = true
    void refreshAfterEnd()
    if (state === 'CONCLUIDA' && capture.data.type === 'TELA') {
      toast.success('Tela capturada', { description: 'A imagem foi salva no registro.' })
      void navigate(`/registros/${capture.data.recordId}`, { replace: true })
    }
  }, [state, capture.data, navigate, refreshAfterEnd])

  if (capture.isPending) {
    return (
      <SessionLayout>
        <Skeleton className="h-10 w-full max-w-3xl" />
        <Skeleton className="aspect-video w-full" />
      </SessionLayout>
    )
  }

  if (capture.isError) {
    const notFound = isAxiosError(capture.error) && capture.error.response?.status === 404
    return (
      <SessionLayout>
        <Alert variant="destructive" className="max-w-2xl">
          <CircleAlertIcon />
          <AlertTitle>
            {notFound ? 'Captura não encontrada' : 'Não foi possível abrir a captura'}
          </AlertTitle>
          <AlertDescription className="flex flex-col items-start gap-3">
            {notFound
              ? 'Só quem iniciou a captura pode acompanhá-la, na organização em que ela começou.'
              : 'Verifique sua conexão e tente de novo.'}
            <Button asChild variant="outline" size="sm">
              <Link to="/capturas/nova">Novo Registro</Link>
            </Button>
          </AlertDescription>
        </Alert>
      </SessionLayout>
    )
  }

  const data = capture.data
  return (
    <SessionLayout>
      <p role="status" className="sr-only">
        {announce(data)}
      </p>
      <LockedFields capture={data} title={title} />
      {isFinalCaptureState(data.state) ? (
        <CaptureEndedPanel capture={data} title={title} />
      ) : data.type === 'TELA' ? (
        <ScreenshotInProgress capture={data} />
      ) : (
        <LiveRecording capture={data} />
      )}
    </SessionLayout>
  )
}

/** Texto lido por leitores de tela quando o estado muda. */
function announce(capture: Capture) {
  if (isFinalCaptureState(capture.state)) return describeEnding(capture).title
  if (capture.state === 'INICIANDO') return 'Abrindo a página no navegador seguro.'
  return capture.type === 'TELA' ? 'Tirando a imagem da página.' : 'Gravando a navegação.'
}

/** Tela: nada a fazer além de esperar o resultado. */
function ScreenshotInProgress({ capture }: { capture: Capture }) {
  return (
    <section
      aria-label="Captura de tela em andamento"
      className="flex aspect-video max-h-96 flex-col items-center justify-center gap-3 rounded-lg border bg-muted px-6 text-center"
    >
      <LoaderCircleIcon aria-hidden className="size-7 animate-spin text-primary" />
      <p className="text-base font-medium">
        {capture.state === 'INICIANDO'
          ? 'Abrindo a página no navegador seguro…'
          : 'Tirando a imagem da página…'}
      </p>
      <p className="text-sm text-muted-foreground">
        Isso costuma levar poucos segundos. O registro abre aqui quando a imagem estiver salva.
      </p>
    </section>
  )
}

/** Vídeo: a página ao vivo, "Parar gravação", partes salvas e créditos gastos. */
function LiveRecording({ capture }: { capture: Capture }) {
  const stop = useStopCapture(capture.id)
  const [stopRequested, setStopRequested] = useState(false)

  const recording = capture.state === 'EM_ANDAMENTO'
  const spent = Math.max(0, capture.creditsDebited - capture.creditsRefunded)
  const stopping = stop.isPending || stopRequested

  const onStop = () =>
    stop.mutate(undefined, {
      onSuccess: () => setStopRequested(true),
      onError: (error) =>
        toast.error('Não foi possível parar a gravação', {
          description: getErrorMessage(error),
        }),
    })

  return (
    <>
      <div className="flex flex-col gap-2">
        <div className="flex flex-wrap items-center gap-3">
          <Button onClick={onStop} disabled={!recording || stopping}>
            <SquareIcon aria-hidden />
            {stopping ? 'Parando e salvando…' : 'Parar gravação'}
          </Button>
          <dl className="flex flex-wrap gap-x-5 gap-y-1 text-sm">
            <div className="flex gap-1.5">
              <dt className="text-muted-foreground">Partes salvas:</dt>
              <dd className="font-medium">{formatNumber(capture.parts)}</dd>
            </div>
            <div className="flex gap-1.5">
              <dt className="text-muted-foreground">Créditos gastos:</dt>
              <dd className="font-medium">{formatCredits(spent)}</dd>
            </div>
          </dl>
          {recording && (
            <div className="ml-auto">
              <RecordingBadge startedAt={capture.startedAt} />
            </div>
          )}
        </div>
        <p className="text-sm text-muted-foreground">
          {capture.state === 'INICIANDO'
            ? 'A gravação começa sozinha assim que a página abrir.'
            : `Tudo o que você fizer no navegador abaixo está sendo gravado. A cada ${CAPTURE_PRICING.videoBlockMinutes} min, mais ${formatCredits(CAPTURE_PRICING.videoBlockCredits)}; a gravação termina sozinha em ${CAPTURE_PRICING.maxVideoMinutes / 60} hora.`}
        </p>
      </div>

      <LiveBrowser capture={capture} recording={recording} stopping={stopping} />
    </>
  )
}

/**
 * Isola o quadro ao vivo: só este componente assina o WebSocket, então os quadros que
 * chegam a cada fração de segundo não re-renderizam a barra ("Parar gravação", partes,
 * créditos, cronômetro) acima — ela só muda quando a captura é consultada.
 */
function LiveBrowser({
  capture,
  recording,
  stopping,
}: {
  capture: Capture
  recording: boolean
  stopping: boolean
}) {
  const refresh = useRefreshEndedCapture(capture.id)
  const socket = useCaptureSocket(capture.id, { enabled: true, onEnded: () => void refresh() })

  const connected = socket.status === 'open'
  const reconnecting = recording && !connected && socket.lastFrame !== null

  return (
    <>
      {reconnecting && (
        <Alert>
          <WifiOffIcon />
          <AlertTitle>Conexão com o navegador perdida</AlertTitle>
          <AlertDescription>Tentando reconectar… A gravação continua no servidor.</AlertDescription>
        </Alert>
      )}

      <RemoteBrowserView
        url={capture.url}
        frame={socket.lastFrame}
        send={socket.send}
        interactive={recording && connected && !stopping}
        recording={recording}
        overlay={liveOverlay(capture, socket.lastFrame !== null, stopping)}
      />
    </>
  )
}

/**
 * O que cobre o navegador antes do primeiro quadro ou enquanto a gravação fecha; `null`
 * sem cobertura. Uma função, e não um componente: um elemento que renderiza `null`
 * ainda seria "truthy" e a moldura da cobertura apareceria por cima da página.
 */
function liveOverlay(capture: Capture, hasFrame: boolean, stopping: boolean): ReactNode {
  if (stopping) {
    return (
      <>
        <LoaderCircleIcon aria-hidden className="size-7 animate-spin text-primary" />
        <p className="text-base font-medium">Salvando a última parte da gravação…</p>
      </>
    )
  }
  if (capture.state === 'INICIANDO' || !hasFrame) {
    return (
      <>
        <LoaderCircleIcon aria-hidden className="size-7 animate-spin text-primary" />
        <p className="text-base font-medium">Abrindo a página no navegador seguro…</p>
        <p className="text-sm text-muted-foreground">Isso costuma levar poucos segundos.</p>
      </>
    )
  }
  return null
}

function SessionLayout({ children }: { children: ReactNode }) {
  return (
    <>
      <PageHeader
        title="Registro de Conteúdo"
        description="Acompanhe a captura até o registro ficar pronto"
      />
      <div className="flex max-w-6xl flex-col gap-6">{children}</div>
    </>
  )
}

/** Título, URL e tipo do registro, só para leitura durante a captura. */
function LockedFields({ capture, title }: { capture: Capture; title: string | undefined }) {
  return (
    <div className="grid grid-cols-1 gap-6 md:grid-cols-[1fr_1fr_auto]">
      <div className="flex flex-col gap-2">
        <Label htmlFor="sessao-titulo">Título do Registro</Label>
        <Input id="sessao-titulo" value={title ?? ''} readOnly className="bg-muted" />
      </div>
      <div className="flex flex-col gap-2">
        <Label htmlFor="sessao-url">URL do site</Label>
        <Input id="sessao-url" value={capture.url} readOnly className="bg-muted font-mono" />
      </div>
      <div className="flex flex-col gap-2">
        <Label htmlFor="sessao-tipo">Tipo</Label>
        <Input
          id="sessao-tipo"
          value={capture.type === 'TELA' ? 'Tela' : 'Vídeo'}
          readOnly
          className="bg-muted md:w-28"
        />
      </div>
    </div>
  )
}
