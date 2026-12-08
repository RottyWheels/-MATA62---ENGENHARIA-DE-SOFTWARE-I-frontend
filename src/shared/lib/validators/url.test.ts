import { describe, expect, it } from 'vitest'

import { isHttpUrl, parseHttpUrl } from './url'

describe('parseHttpUrl', () => {
  it('aceita http e https', () => {
    expect(parseHttpUrl('https://exemplo.com/x')?.href).toBe('https://exemplo.com/x')
    expect(parseHttpUrl('http://exemplo.com')?.protocol).toBe('http:')
  })

  it('recusa esquemas perigosos e URLs malformadas', () => {
    expect(parseHttpUrl('javascript:alert(1)')).toBeUndefined()
    expect(parseHttpUrl('data:text/html,<script>')).toBeUndefined()
    expect(parseHttpUrl('mailto:a@b.c')).toBeUndefined()
    expect(parseHttpUrl('http://[')).toBeUndefined()
  })

  it('resolve contra uma base quando dada', () => {
    expect(parseHttpUrl('/caminho', 'https://exemplo.com')?.href).toBe(
      'https://exemplo.com/caminho',
    )
    expect(isHttpUrl('/caminho', 'https://exemplo.com')).toBe(true)
    expect(isHttpUrl('/caminho')).toBe(false)
  })
})
