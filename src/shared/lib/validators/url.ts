/**
 * Faz o parse de `value` (opcionalmente contra uma base) e só devolve a URL quando o esquema é
 * `http`/`https`. Esquemas perigosos como `javascript:`/`data:` e entradas malformadas viram
 * `undefined` — base para montar links ou validar endereços sem risco de esquema injetado.
 */
export function parseHttpUrl(value: string, base?: string | URL): URL | undefined {
  let url: URL
  try {
    url = new URL(value, base)
  } catch {
    return undefined
  }
  if (url.protocol !== 'http:' && url.protocol !== 'https:') return undefined
  return url
}

/** `true` se `value` é uma URL http(s) válida. */
export function isHttpUrl(value: string, base?: string | URL): boolean {
  return parseHttpUrl(value, base) !== undefined
}
