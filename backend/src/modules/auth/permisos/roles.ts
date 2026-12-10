import { RolUsuario } from '@prisma/client';

/**
 * Set de permisos por defecto de cada rol. Formato: "recurso:accion".
 * ADMIN bypassa toda verificación (ver PermissionsGuard).
 *
 * Estos defaults son conservadores — se amplían con la tabla UsuarioPermiso
 * para dar excepciones por usuario (ej. un CARGA que puede ver datos sensibles
 * de empleados, o un CONSULTA al que se le permite anular).
 */
export const PERMISOS_POR_ROL: Record<RolUsuario, Set<string>> = {
  ADMIN: new Set(), // bypass total

  CARGA: new Set([
    // Maestros
    'obras:ver', 'obras:crear', 'obras:editar',
    'beneficiarios:ver', 'beneficiarios:crear', 'beneficiarios:editar',
    'empresas:ver', 'empresas:crear', 'empresas:editar',
    'empleados:ver', 'empleados:crear', 'empleados:editar',
    'categorias_empleados:ver', 'categorias_empleados:crear', 'categorias_empleados:editar',
    'categorias:ver', 'categorias:crear', 'categorias:editar',
    'cajas:ver', 'cajas:crear', 'cajas:editar',

    // Billetera
    'cotizaciones:ver',
    'movimientos:ver', 'movimientos:crear',
    // B5 (acta 2026-12-10): CARGA puede pedir una anulación; ADMIN la aprueba.
    'movimientos:solicitar_anulacion',
    'cheques:ver', 'cheques:crear', 'cheques:cambiar_estado',

    // Personas y compromisos
    'liquidaciones:ver', 'liquidaciones:crear', 'liquidaciones:editar',
    'prestamos_empleados:ver', 'prestamos_empleados:crear', 'prestamos_empleados:editar',
    'certificaciones:ver', 'certificaciones:crear',
    'contratos_cuotas:ver', 'contratos_cuotas:crear',
    'compromisos:ver', 'compromisos:crear',
    'proveedores:ver', 'proveedores:editar',
    'vehiculos:ver', 'vehiculos:editar',
    'recibos:ver', 'recibos:generar',

    // Reportes
    'reportes:ver',
  ]),

  CONSULTA: new Set([
    'obras:ver',
    'beneficiarios:ver',
    'empresas:ver',
    'empleados:ver',
    'categorias_empleados:ver',
    'categorias:ver',
    'cajas:ver',
    'cotizaciones:ver',
    'movimientos:ver',
    'cheques:ver',
    'liquidaciones:ver',
    'prestamos_empleados:ver',
    'certificaciones:ver',
    'contratos_cuotas:ver',
    'compromisos:ver',
    'proveedores:ver',
    'vehiculos:ver',
    'recibos:ver',
    'reportes:ver',
  ]),
};

export function keyPermiso(recurso: string, accion: string): string {
  return `${recurso}:${accion}`;
}
