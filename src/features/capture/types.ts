/**
 * Estados, tipos e protocolo do WebSocket da captura, conforme o módulo `capture` do backend
 * (README do backend, seção "API", item "Captura").
 */

/** O que a captura produz: uma imagem da página ou um vídeo da navegação, gravado em partes. */
export const CAPTURE_TYPES = ['TELA', 'VIDEO'] as const

export type CaptureType = (typeof CAPTURE_TYPES)[number]

/**
 * Estado da captura:
 * - `INICIANDO`: créditos debitados e registro criado; o navegador ainda abre a página;
 * - `EM_ANDAMENTO`: página aberta; gravando ou tirando a imagem;
 * - `CONCLUIDA`: terminou normalmente; o registro foi concluído;
 * - `INTERROMPIDA`: parou no meio; o registro ficou com as partes já salvas;
 * - `FALHOU`: não produziu nada útil; o crédito foi estornado.
 */
export const CAPTURE_STATES = [
  'INICIANDO',
  'EM_ANDAMENTO',
  'CONCLUIDA',
  'INTERROMPIDA',
  'FALHOU',
] as const

export type CaptureState = (typeof CAPTURE_STATES)[number]

export const FINAL_CAPTURE_STATES: readonly CaptureState[] = ['CONCLUIDA', 'INTERROMPIDA', 'FALHOU']

export const isFinalCaptureState = (state: CaptureState | null | undefined) =>
  !!state && FINAL_CAPTURE_STATES.includes(state)

/**
 * Motivo do fim, que o backend preenche quando a captura termina. A lista não é fechada:
 * um código novo cai na mensagem genérica.
 */
export type CaptureEndReason =
  | 'PARADA_PELO_USUARIO'
  | 'SALDO_ESGOTADO'
  | 'DURACAO_MAXIMA'
  | 'PAGINA_NAO_ABRIU'
  | 'FALHA_DO_MOTOR'
  | 'REINICIO_DO_SISTEMA'
  | 'SEM_CAPACIDADE'
  | (string & {})

/**
 * Ações do usuário enviadas ao navegador remoto, em JSON. Coordenadas na área visível
 * da página remota (1280 × 720 por padrão no backend).
 */
export type ClientMessage =
  | { type: 'click'; x: number; y: number }
  | { type: 'scroll'; deltaX: number; deltaY: number }
  /** Texto digitado no elemento com foco. */
  | { type: 'text'; text: string }
  /** Tecla especial (ver {@link SPECIAL_KEYS}). */
  | { type: 'key'; key: string }
  /** Endereço digitado; o backend ignora endereços internos. */
  | { type: 'navigate'; url: string }
  | { type: 'back' }

/** Teclas especiais que o backend repassa ao navegador. */
export const SPECIAL_KEYS: ReadonlySet<string> = new Set([
  'Enter',
  'Tab',
  'Backspace',
  'Escape',
  'ArrowUp',
  'ArrowDown',
  'ArrowLeft',
  'ArrowRight',
])

/** Código com que o servidor fecha o WebSocket quando a captura termina. */
export const CAPTURE_ENDED_CLOSE_CODE = 4000

export type SocketStatus = 'connecting' | 'open' | 'closed' | 'ended'

/** Quadro do navegador remoto: um JPEG recebido como mensagem binária. */
export type CaptureFrame = Blob
