// API pública da feature de captura (módulo `capture` do backend, REQ 08–11).
// As páginas não são exportadas aqui: o router as carrega sob demanda (lazy).

export type { Capture, CreateCaptureRequest } from './api/types'
export { CAPTURE_ENDPOINTS } from './api/endpoints'
export type { CaptureEndReason, CaptureState, CaptureType, ClientMessage } from './types'
export { CAPTURE_ENDED_CLOSE_CODE } from './types'
export { CAPTURE_PRICING } from './lib/pricing'
