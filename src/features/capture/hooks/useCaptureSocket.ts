import { useCallback, useEffect, useRef, useState } from 'react'

import { CAPTURE_ENDPOINTS } from '../api/endpoints'
import {
  CAPTURE_ENDED_CLOSE_CODE,
  type CaptureFrame,
  type ClientMessage,
  type SocketStatus,
} from '../types'

const INITIAL_BACKOFF_MS = 500
const MAX_BACKOFF_MS = 10_000

export function captureSocketUrl(
  captureId: string,
  loc: Pick<Location, 'protocol' | 'host'> = window.location,
) {
  const protocol = loc.protocol === 'https:' ? 'wss' : 'ws'
  return `${protocol}://${loc.host}${CAPTURE_ENDPOINTS.live(captureId)}`
}

type Options = {
  /** Conecta só enquanto a captura roda; `false` fecha a conexão. */
  enabled: boolean
  /** O servidor fechou com o código 4000: a captura terminou (consultar o estado). */
  onEnded?: () => void
}

/**
 * Captura ao vivo: recebe os quadros JPEG (mensagens binárias) e envia as ações do usuário
 * em JSON. Autenticada pelo cookie de sessão (mesma origem). Reconecta com backoff
 * exponencial até o servidor fechar com o código 4000 ou `enabled` virar `false`.
 */
export function useCaptureSocket(captureId: string | undefined, { enabled, onEnded }: Options) {
  // Qual conexão o estado descreve: ao trocar de captura ou desligar, nada da anterior fica.
  const connection = captureId && enabled ? captureId : null
  const [status, setStatus] = useState<SocketStatus>(connection ? 'connecting' : 'closed')
  const [lastFrame, setLastFrame] = useState<CaptureFrame | null>(null)
  const [described, setDescribed] = useState(connection)
  if (described !== connection) {
    setDescribed(connection)
    setStatus(connection ? 'connecting' : 'closed')
    setLastFrame(null)
  }
  const socketRef = useRef<WebSocket | null>(null)
  const onEndedRef = useRef(onEnded)

  useEffect(() => {
    onEndedRef.current = onEnded
  }, [onEnded])

  useEffect(() => {
    if (!captureId || !enabled) return

    let disposed = false
    let attempt = 0
    let retryTimer: ReturnType<typeof setTimeout> | undefined

    const connect = () => {
      const ws = new WebSocket(captureSocketUrl(captureId))
      ws.binaryType = 'blob'
      socketRef.current = ws

      ws.onopen = () => {
        attempt = 0
        setStatus('open')
      }
      ws.onmessage = (event: MessageEvent) => {
        // Só os quadros chegam do servidor; texto é ignorado.
        if (event.data instanceof Blob) setLastFrame(event.data)
      }
      ws.onclose = (event: CloseEvent) => {
        if (socketRef.current === ws) socketRef.current = null
        if (disposed) return
        if (event.code === CAPTURE_ENDED_CLOSE_CODE) {
          setStatus('ended')
          onEndedRef.current?.()
          return
        }
        // Queda (ou recusa no handshake): tenta de novo; a consulta do estado diz se acabou.
        const wait = Math.min(INITIAL_BACKOFF_MS * 2 ** attempt, MAX_BACKOFF_MS)
        attempt++
        setStatus('closed')
        retryTimer = setTimeout(() => {
          setStatus('connecting')
          connect()
        }, wait)
      }
    }

    connect()

    return () => {
      disposed = true
      clearTimeout(retryTimer)
      socketRef.current?.close()
      socketRef.current = null
    }
  }, [captureId, enabled])

  /** Envia uma ação; retorna `false` se a conexão não estiver aberta. */
  const send = useCallback((message: ClientMessage) => {
    const ws = socketRef.current
    if (!ws || ws.readyState !== WebSocket.OPEN) return false
    ws.send(JSON.stringify(message))
    return true
  }, [])

  return { status, lastFrame, send }
}
