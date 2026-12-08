import type { Permission } from '@/features/organizations'

/** `permission`: o item só aparece para quem a tem na organização ativa. */
export type NavItem = { to: string; label: string; permission?: Permission }

/** Ordem e nomes do Figma. */
export const NAV_ITEMS: NavItem[] = [
  { to: '/capturas/nova', label: 'Novo Registro', permission: 'CRIAR_REGISTROS' },
  { to: '/registros', label: 'Lista dos Registros' },
  { to: '/creditos', label: 'Comprar Créditos', permission: 'COMPRAR_CREDITOS' },
  { to: '/organizacao', label: 'Organização', permission: 'GERIR_ORGANIZACAO' },
  { to: '/perfil', label: 'Meu Perfil' },
]
