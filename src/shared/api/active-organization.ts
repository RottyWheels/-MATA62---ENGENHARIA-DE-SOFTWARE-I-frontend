/**
 * ID da organização que a tela está mostrando, enviado no cabeçalho `X-Organizacao-Id`.
 * Fica em `shared` para o cliente HTTP não depender da feature `organizations`, que é quem
 * escreve aqui. Só em memória.
 */
let displayedId: string | undefined

export const ORGANIZATION_HEADER = 'X-Organizacao-Id'

export const getDisplayedOrganizationId = () => displayedId

export function setDisplayedOrganizationId(id: string | undefined) {
  displayedId = id
}

/** `changed`: a sessão está em outra organização; `permission`: o papel pode ter mudado. */
export type StaleReason = 'changed' | 'permission'

let onStale: ((reason: StaleReason) => void) | undefined

/** A feature `organizations` registra aqui como recarregar a organização ativa. */
export function setStaleOrganizationHandler(handler: typeof onStale) {
  onStale = handler
}

export const notifyStaleOrganization = (reason: StaleReason) => onStale?.(reason)
