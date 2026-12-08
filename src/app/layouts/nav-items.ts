import type { Permission } from '@/features/organizations'

/**
 * `permission`: o item só aparece para quem a tem na organização ativa. `contract`: rótulo e
 * permissão numa instalação por contrato, em que os créditos são concedidos, não vendidos.
 */
export type NavItem = {
  to: string
  label: string
  permission?: Permission
  contract?: { label: string; permission: Permission }
}

/** Ordem e nomes do Figma. */
export const NAV_ITEMS: NavItem[] = [
  { to: '/capturas/nova', label: 'Novo Registro', permission: 'CRIAR_REGISTROS' },
  { to: '/registros', label: 'Lista dos Registros' },
  {
    to: '/creditos',
    label: 'Comprar Créditos',
    permission: 'COMPRAR_CREDITOS',
    contract: { label: 'Créditos', permission: 'CONSULTAR_CREDITOS' },
  },
  { to: '/organizacao', label: 'Organização', permission: 'GERIR_ORGANIZACAO' },
  { to: '/perfil', label: 'Meu Perfil' },
]
