/**
 * Limpieza selectiva: borra MOVIMIENTOS y CERTIFICACIONES (con todo lo que
 * depende de ellos) para arrancar una nueva ronda de pruebas.
 *
 * Pedido Dani / Mateo 2026-12-03.
 *
 * MANTIENE (sin tocar):
 *   - Usuarios, config de empresa, cotizaciones del dólar
 *   - Obras, clientes, empresas, vehículos
 *   - Beneficiarios (empleados, proveedores, contratistas, profesionales)
 *   - EmpleadoLegajo, CategoriaEmpleado, historial de jornales, aliases
 *   - CategoriaGasto
 *   - Cajas (quedan como están — saldos vuelven a 0 porque no hay movimientos)
 *   - Resúmenes de proveedores (cuenta corriente histórica)
 *   - Contratos de cuotas con profesionales (se mantienen; las cuotas
 *     pagadas vuelven a PENDIENTE para poder volver a pagarlas)
 *   - VencimientoRecurrente (los compromisos generados sí se borran)
 *   - Migración (lotes y filas) — asumimos que la queremos conservar
 *
 * BORRA:
 *   - Movimiento + Imputacion + MovimientoVehiculo
 *   - Cheque (todos, EN_CARTERA y ENTREGADO)
 *   - Recibo (asociado a los movimientos)
 *   - Certificacion
 *   - LiquidacionSemanal + LiquidacionItem + LiquidacionItemConcepto + LiquidacionPago
 *   - PrestamoEmpleado + PrestamoAplicacion
 *   - AdelantoEmpleado (FK a Movimiento, hay que borrarlo antes)
 *   - Vacacion
 *   - CompromisoPago
 *
 * RESETEA:
 *   - Cuota: estado PAGADA → PENDIENTE y movimientoId → null
 *
 * Uso:
 *   pnpm --filter @cardi/backend exec ts-node \
 *     prisma/scripts/limpiar-mov-y-cert.ts
 *
 * Idempotente: se puede correr varias veces sin romper.
 */
import { EstadoCuota, PrismaClient } from '@prisma/client';

const prisma = new PrismaClient();

async function main() {
  console.log('[limpiar] Borrando movimientos, cheques y certificaciones…\n');

  await prisma.$transaction(
    async (tx) => {
      const paso = (label: string, count: number) =>
        console.log(`  - ${label.padEnd(34)} ${count}`);

      // ========== FASE 1: hojas transaccionales ==========
      paso('PrestamoAplicacion', (await tx.prestamoAplicacion.deleteMany({})).count);
      paso(
        'LiquidacionItemConcepto',
        (await tx.liquidacionItemConcepto.deleteMany({})).count,
      );
      paso('LiquidacionPago', (await tx.liquidacionPago.deleteMany({})).count);
      paso('Imputacion', (await tx.imputacion.deleteMany({})).count);
      paso('MovimientoVehiculo', (await tx.movimientoVehiculo.deleteMany({})).count);
      paso('AdelantoEmpleado', (await tx.adelantoEmpleado.deleteMany({})).count);
      paso('Vacacion', (await tx.vacacion.deleteMany({})).count);
      paso('CompromisoPago', (await tx.compromisoPago.deleteMany({})).count);

      // ========== FASE 2: resetear cuotas de contratos pagadas ==========
      const cuotasReset = await tx.cuota.updateMany({
        where: {
          OR: [{ movimientoId: { not: null } }, { estado: EstadoCuota.PAGADA }],
        },
        data: { movimientoId: null, estado: EstadoCuota.PENDIENTE },
      });
      paso('Cuota (reset a PENDIENTE)', cuotasReset.count);

      // ========== FASE 3: entidades intermedias ==========
      paso('LiquidacionItem', (await tx.liquidacionItem.deleteMany({})).count);
      paso('PrestamoEmpleado', (await tx.prestamoEmpleado.deleteMany({})).count);
      paso('Certificacion', (await tx.certificacion.deleteMany({})).count);

      // Movimientos ANTES que Recibo y Cheque (tienen FK hacia ellos)
      paso('Movimiento', (await tx.movimiento.deleteMany({})).count);

      paso('Recibo', (await tx.recibo.deleteMany({})).count);
      paso('Cheque', (await tx.cheque.deleteMany({})).count);

      // ========== FASE 4: padres ==========
      paso('LiquidacionSemanal', (await tx.liquidacionSemanal.deleteMany({})).count);
    },
    { timeout: 60_000 },
  );

  console.log('\n[limpiar] Listo. Datos transaccionales borrados.');
  console.log(
    '[limpiar] Mantenido: usuarios, obras, empleados, proveedores, categorías, cajas, resúmenes, cotizaciones.',
  );
  console.log(
    '[limpiar] Borrado:   movimientos, cheques, certificaciones, liquidaciones, préstamos, recibos, vacaciones, compromisos.',
  );
}

main()
  .then(() => process.exit(0))
  .catch((err) => {
    console.error('\n[limpiar] Error:', err);
    process.exit(1);
  })
  .finally(() => prisma.$disconnect());
