import type { Role } from '../api/types'

export type Permission =
  | 'CONSULTAR_REGISTROS'
  | 'EXPORTAR_REGISTROS'
  | 'CRIAR_REGISTROS'
  | 'CONSULTAR_CREDITOS'
  | 'COMPRAR_CREDITOS'
  | 'GERIR_ORGANIZACAO'

/** Espelho do `Role` do backend, que é quem decide: aqui só se esconde ou desabilita. */
export const ROLE_PERMISSIONS: Record<Role, readonly Permission[]> = {
  ADMINISTRADOR: [
    'CONSULTAR_REGISTROS',
    'EXPORTAR_REGISTROS',
    'CRIAR_REGISTROS',
    'CONSULTAR_CREDITOS',
    'COMPRAR_CREDITOS',
    'GERIR_ORGANIZACAO',
  ],
  REGISTRADOR: [
    'CRIAR_REGISTROS',
    'CONSULTAR_REGISTROS',
    'EXPORTAR_REGISTROS',
    'CONSULTAR_CREDITOS',
  ],
  CONSULTA: ['CONSULTAR_REGISTROS', 'EXPORTAR_REGISTROS', 'CONSULTAR_CREDITOS'],
}

/** Um papel desconhecido (novo no backend) não ganha permissão nenhuma. */
export const roleAllows = (role: Role | undefined, permission: Permission) =>
  !!role && !!ROLE_PERMISSIONS[role]?.includes(permission)
