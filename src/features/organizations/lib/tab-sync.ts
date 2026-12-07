/**
 * Avisa as outras abas que a organização ativa mudou: a sessão é uma só para todas.
 * Usa `BroadcastChannel` e, sem ele, o evento `storage`. A mensagem leva só o ID.
 */
export const TAB_SYNC_CHANNEL = 'veridt-organizacao'

export function publishOrganizationChange(organizationId: string) {
  if (typeof BroadcastChannel !== 'undefined') {
    const channel = new BroadcastChannel(TAB_SYNC_CHANNEL)
    channel.postMessage({ organizationId })
    channel.close()
    return
  }
  try {
    // O horário faz o valor mudar sempre: sem mudança, não há evento.
    localStorage.setItem(TAB_SYNC_CHANNEL, JSON.stringify({ organizationId, at: Date.now() }))
  } catch {
    // Storage bloqueado: sobra o cabeçalho `X-Organizacao-Id` como proteção.
  }
}

/** Retorna a função que cancela a inscrição. */
export function subscribeOrganizationChange(onChange: () => void) {
  if (typeof BroadcastChannel !== 'undefined') {
    const channel = new BroadcastChannel(TAB_SYNC_CHANNEL)
    channel.onmessage = () => onChange()
    return () => channel.close()
  }
  const listener = (event: StorageEvent) => {
    if (event.key === TAB_SYNC_CHANNEL && event.newValue) onChange()
  }
  window.addEventListener('storage', listener)
  return () => window.removeEventListener('storage', listener)
}
