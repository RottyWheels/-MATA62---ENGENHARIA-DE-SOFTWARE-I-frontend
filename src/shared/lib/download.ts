/**
 * Salva um arquivo que veio da API (Blob) com o nome dado. Usado para
 * relatórios e pacotes ZIP: a requisição passa pelo Axios, com sessão e
 * tratamento de erro, em vez de um link direto para a API.
 */
export function saveBlob(blob: Blob, filename: string) {
  const url = URL.createObjectURL(blob)
  const link = document.createElement('a')
  link.href = url
  link.download = filename
  link.rel = 'noopener'
  document.body.append(link)
  link.click()
  link.remove()
  // Dá tempo ao navegador de começar o download antes de liberar a memória.
  setTimeout(() => URL.revokeObjectURL(url), 1_000)
}

/** Nome do arquivo no `Content-Disposition`; `filename*` (UTF-8) tem prioridade. */
export function filenameFromDisposition(header: string | undefined) {
  if (!header) return undefined
  const encoded = /filename\*=UTF-8''([^;]+)/i.exec(header)?.[1]
  if (encoded) {
    try {
      return decodeURIComponent(encoded.trim())
    } catch {
      // Codificação inválida: tenta o `filename` simples.
    }
  }
  const plain = /filename=(?:"([^"]*)"|([^;]+))/i.exec(header)
  return (plain?.[1] ?? plain?.[2])?.trim() || undefined
}
