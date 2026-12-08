import { ArrowLeftIcon, LockIcon } from 'lucide-react'
import {
  useEffect,
  useRef,
  useState,
  type ClipboardEvent,
  type FormEvent,
  type KeyboardEvent,
  type MouseEvent,
  type ReactNode,
} from 'react'

import { Button } from '@/shared/components/ui/button'
import { cn } from '@/shared/lib/utils'

import { SPECIAL_KEYS, type CaptureFrame, type ClientMessage } from '../types'

/** Área visível padrão do navegador remoto no backend. */
const REMOTE_WIDTH = 1280
const REMOTE_HEIGHT = 720

/** Converte a posição do mouse no canvas (CSS) para a área visível remota. */
function toRemotePoint(canvas: HTMLCanvasElement, clientX: number, clientY: number) {
  const rect = canvas.getBoundingClientRect()
  if (!rect.width || !rect.height) return { x: 0, y: 0 }
  const x = ((clientX - rect.left) * canvas.width) / rect.width
  const y = ((clientY - rect.top) * canvas.height) / rect.height
  return { x: Math.round(x), y: Math.round(y) }
}

function isHttpUrl(value: string) {
  try {
    const url = new URL(value)
    return url.protocol === 'http:' || url.protocol === 'https:'
  } catch {
    return false
  }
}

/** Desenha o JPEG no canvas, que assume o tamanho da imagem. */
async function drawFrame(canvas: HTMLCanvasElement, frame: Blob) {
  const ctx = canvas.getContext('2d')
  if (!ctx) return
  if (typeof createImageBitmap === 'function') {
    const bitmap = await createImageBitmap(frame)
    if (canvas.width !== bitmap.width) canvas.width = bitmap.width
    if (canvas.height !== bitmap.height) canvas.height = bitmap.height
    ctx.drawImage(bitmap, 0, 0)
    bitmap.close()
    return
  }
  const url = URL.createObjectURL(frame)
  try {
    const image = new Image()
    await new Promise<void>((resolve, reject) => {
      image.onload = () => resolve()
      image.onerror = () => reject(new Error('Quadro ilegível'))
      image.src = url
    })
    if (canvas.width !== image.naturalWidth) canvas.width = image.naturalWidth
    if (canvas.height !== image.naturalHeight) canvas.height = image.naturalHeight
    ctx.drawImage(image, 0, 0)
  } finally {
    URL.revokeObjectURL(url)
  }
}

type Props = {
  /** Endereço inicial da barra do navegador. */
  url: string
  /** Último quadro recebido pelo WebSocket. */
  frame: CaptureFrame | null
  /** Envia clique, rolagem, teclado e navegação ao navegador remoto. */
  send: (message: ClientMessage) => boolean
  /** Aceita interação (gravação em andamento e conexão aberta). */
  interactive: boolean
  /** Conteúdo por cima do quadro: abrindo a página, reconectando, fim. */
  overlay?: ReactNode
  /** Destaque de gravação em andamento (moldura azul). */
  recording?: boolean
}

/**
 * O navegador remoto: barra de endereço (com voltar) e o último quadro da página, num
 * canvas que repassa clique, rolagem e teclado. Só exibe; quem cuida do WebSocket e do
 * estado da captura é a página.
 */
export function RemoteBrowserView({ url, frame, send, interactive, overlay, recording }: Props) {
  const canvasRef = useRef<HTMLCanvasElement>(null)
  const [address, setAddress] = useState(url)
  const [addressError, setAddressError] = useState(false)

  useEffect(() => {
    const canvas = canvasRef.current
    if (!canvas || !frame) return
    drawFrame(canvas, frame).catch(() => {
      // Quadro corrompido: o próximo substitui.
    })
  }, [frame])

  // `wheel` precisa de listener não passivo para impedir a rolagem da página.
  useEffect(() => {
    const canvas = canvasRef.current
    if (!canvas || !interactive) return
    const onWheel = (event: WheelEvent) => {
      event.preventDefault()
      send({
        type: 'scroll',
        deltaX: Math.round(event.deltaX),
        deltaY: Math.round(event.deltaY),
      })
    }
    canvas.addEventListener('wheel', onWheel, { passive: false })
    return () => canvas.removeEventListener('wheel', onWheel)
  }, [send, interactive])

  const handleClick = (event: MouseEvent<HTMLCanvasElement>) => {
    if (!interactive) return
    event.currentTarget.focus()
    send({ type: 'click', ...toRemotePoint(event.currentTarget, event.clientX, event.clientY) })
  }

  const handleKeyDown = (event: KeyboardEvent<HTMLCanvasElement>) => {
    // Tab continua navegando pela página para não prender o foco; atalhos ficam com o navegador.
    if (!interactive || event.key === 'Tab' || event.ctrlKey || event.metaKey || event.altKey) {
      return
    }
    if (SPECIAL_KEYS.has(event.key)) {
      event.preventDefault()
      send({ type: 'key', key: event.key })
    } else if (event.key.length === 1) {
      event.preventDefault()
      send({ type: 'text', text: event.key })
    }
  }

  const handlePaste = (event: ClipboardEvent<HTMLCanvasElement>) => {
    if (!interactive) return
    const text = event.clipboardData.getData('text')
    if (text) {
      event.preventDefault()
      send({ type: 'text', text })
    }
  }

  const navigate = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault()
    const target = address.trim()
    if (!isHttpUrl(target)) {
      setAddressError(true)
      return
    }
    setAddressError(false)
    send({ type: 'navigate', url: target })
    canvasRef.current?.focus()
  }

  return (
    <div className={cn('rounded-xl', recording && 'bg-blue-700 p-[3px]')}>
      <div className="overflow-hidden rounded-[10px] border bg-background">
        <form
          onSubmit={navigate}
          className="flex items-center gap-2 border-b bg-muted px-3.5 py-2"
          aria-label="Barra de endereço"
        >
          <Button
            type="button"
            variant="ghost"
            size="icon"
            className="size-8"
            disabled={!interactive}
            onClick={() => send({ type: 'back' })}
            aria-label="Voltar à página anterior"
          >
            <ArrowLeftIcon aria-hidden />
          </Button>
          <div
            className={cn(
              'flex min-w-0 flex-1 items-center gap-2 rounded-md border bg-background px-3 py-1',
              addressError && 'border-destructive',
            )}
          >
            <LockIcon aria-hidden className="size-3.5 shrink-0 text-muted-foreground" />
            <input
              value={address}
              onChange={(event) => {
                setAddress(event.target.value)
                setAddressError(false)
              }}
              readOnly={!interactive}
              aria-label="Endereço da página"
              aria-invalid={addressError || undefined}
              aria-describedby={addressError ? 'endereco-erro' : undefined}
              inputMode="url"
              autoComplete="off"
              spellCheck={false}
              className="min-w-0 flex-1 bg-transparent font-mono text-xs outline-none sm:text-sm"
            />
          </div>
          <Button type="submit" variant="outline" size="sm" disabled={!interactive}>
            Ir
          </Button>
        </form>
        {addressError && (
          <p id="endereco-erro" className="border-b px-3.5 py-1.5 text-xs text-destructive">
            Informe o endereço completo, começando com http:// ou https://.
          </p>
        )}

        <div className="relative aspect-video bg-muted">
          <canvas
            ref={canvasRef}
            width={REMOTE_WIDTH}
            height={REMOTE_HEIGHT}
            tabIndex={interactive ? 0 : -1}
            aria-label="Navegador remoto. Clique para interagir; use Tab para sair."
            className="block h-full w-full cursor-default outline-none focus-visible:ring-3 focus-visible:ring-ring/50"
            onClick={handleClick}
            onContextMenu={(event) => event.preventDefault()}
            onKeyDown={handleKeyDown}
            onPaste={handlePaste}
          />
          {overlay && (
            <div
              data-slot="browser-overlay"
              className="absolute inset-0 flex flex-col items-center justify-center gap-3 bg-muted/95 px-6 text-center"
            >
              {overlay}
            </div>
          )}
        </div>
      </div>
    </div>
  )
}
