/**
 * Token do convite fora da URL: a página o lê do link uma vez e o guarda só nesta aba
 * (sessionStorage), para sobreviver ao login (`?redirect=/convite`) sem ficar no histórico, no
 * `Referer` nem no endereço de redirecionamento. Sai daqui quando o convite é usado ou recusado.
 */
const KEY = 'veridt:invitation-token'

export const INVITATION_PATH = '/convite'

export function rememberInvitationToken(token: string) {
  try {
    sessionStorage.setItem(KEY, token)
  } catch {
    // Sem armazenamento (modo privado restrito): o token vale só enquanto a página está aberta.
  }
}

export function readInvitationToken() {
  try {
    return sessionStorage.getItem(KEY) ?? ''
  } catch {
    return ''
  }
}

export function forgetInvitationToken() {
  try {
    sessionStorage.removeItem(KEY)
  } catch {
    // Nada guardado.
  }
}
