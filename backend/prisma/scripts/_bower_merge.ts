/**
 * Mueve todos los datos de "Bowuer" (mal escrita) → "Bower" (correcta) y
 * elimina "Bowuer". Reportado por Marcelo 2026-12-18.
 *
 * Uso:
 *   pnpm exec ts-node prisma/scripts/_bower_merge.ts --dry-run
 *   pnpm exec ts-node prisma/scripts/_bower_merge.ts --execute
 */
import { PrismaClient } from '@prisma/client';
const prisma = new PrismaClient();

const SRC = 'Bowuer';
const DST = 'Bower';

async function main() {
  const execute = process.argv.includes('--execute');

  const src = await prisma.obra.findUnique({ where: { nombre: SRC } });
  const dst = await prisma.obra.findUnique({ where: { nombre: DST } });
  if (!src) throw new Error(`No existe la obra "${SRC}"`);
  if (!dst) throw new Error(`No existe la obra "${DST}"`);
  if (src.id === dst.id) throw new Error('Son la misma obra');

  console.log(`SRC ${SRC} id=${src.id}  →  DST ${DST} id=${dst.id}`);

  await prisma.$transaction(async (tx) => {  // eslint-disable-line @typescript-eslint/no-unused-vars
    // 1) Resolver conflictos: si un mismo movimiento tiene imputaciones a SRC
    // y a DST (unique [movimientoId, obraId]), sumar ambas en la de DST y
    // borrar la de SRC. Pasa cuando el reparto automático "General"
    // asignó a ambas obras activas.
    const impDst = await tx.imputacion.findMany({
      where: { obraId: dst.id },
      select: { movimientoId: true },
    });
    const movIdsDst = impDst.map((i) => i.movimientoId);
    const conflictos = await tx.imputacion.findMany({
      where: { obraId: src.id, movimientoId: { in: movIdsDst } },
    });
    for (const impSrc of conflictos) {
      const impDstReg = await tx.imputacion.findFirst({
        where: { movimientoId: impSrc.movimientoId, obraId: dst.id },
      });
      if (!impDstReg) continue;
      await tx.imputacion.update({
        where: { id: impDstReg.id },
        data: {
          monto: impDstReg.monto.plus(impSrc.monto),
          porcentaje: impDstReg.porcentaje.plus(impSrc.porcentaje),
        },
      });
      await tx.imputacion.delete({ where: { id: impSrc.id } });
    }
    console.log(`  Conflictos resueltos (sumados a DST): ${conflictos.length}`);

    const imp = await tx.imputacion.updateMany({
      where: { obraId: src.id },
      data: { obraId: dst.id },
    });
    console.log(`  Imputaciones movidas:                 ${imp.count}`);

    const movIng = await tx.movimiento.updateMany({
      where: { obraIngresoId: src.id },
      data: { obraIngresoId: dst.id },
    });
    console.log(`  Movimientos ingreso→obra movidos:     ${movIng.count}`);

    const liqs = await tx.liquidacionSemanal.updateMany({
      where: { obraId: src.id },
      data: { obraId: dst.id },
    });
    console.log(`  Liquidaciones movidas:                ${liqs.count}`);

    const conc = await tx.liquidacionItemConcepto.updateMany({
      where: { obraId: src.id },
      data: { obraId: dst.id },
    });
    console.log(`  Conceptos liq movidos:                ${conc.count}`);

    const cert = await tx.certificacion.updateMany({
      where: { obraId: src.id },
      data: { obraId: dst.id },
    });
    console.log(`  Certificaciones (contrat.) movidas:   ${cert.count}`);

    const ctr = await tx.contratoCuota.updateMany({
      where: { obraId: src.id },
      data: { obraId: dst.id },
    });
    console.log(`  Contratos cuotas movidos:             ${ctr.count}`);

    const venc = await tx.vencimientoRecurrente.updateMany({
      where: { obraId: src.id },
      data: { obraId: dst.id },
    });
    console.log(`  Vencimientos movidos:                 ${venc.count}`);

    const comp = await tx.compromisoPago.updateMany({
      where: { obraId: src.id },
      data: { obraId: dst.id },
    });
    console.log(`  Compromisos movidos:                  ${comp.count}`);

    const res = await tx.proveedorResumenItem.updateMany({
      where: { obraId: src.id },
      data: { obraId: dst.id },
    });
    console.log(`  Resúmenes de proveedores movidos:     ${res.count}`);

    const adel = await tx.adelantoEmpleado.updateMany({
      where: { obraId: src.id },
      data: { obraId: dst.id },
    });
    console.log(`  Adelantos empleado movidos:           ${adel.count}`);

    const emps = await tx.empleadoLegajo.updateMany({
      where: { obraActualId: src.id },
      data: { obraActualId: dst.id },
    });
    console.log(`  Empleados (obra actual) movidos:      ${emps.count}`);

    // Borrar la obra SRC
    console.log(`  Eliminando obra "${SRC}" …`);
    await tx.obra.delete({ where: { id: src.id } });
    console.log(`  ✓ Obra "${SRC}" eliminada.`);

    if (!execute) {
      console.log('\n[DRY-RUN] Lanzando rollback…');
      throw new Error('__dry_run_rollback__');
    }
  }, { timeout: 60000, maxWait: 10000 });

  if (execute) {
    const imp = await prisma.imputacion.count({
      where: { obraId: dst.id },
    });
    console.log(`\n✓ Merge completo. Imputaciones totales en "${DST}": ${imp}`);
  }
}

main()
  .then(() => process.exit(0))
  .catch((e) => {
    if (String(e.message).includes('__dry_run_rollback__')) {
      console.log('\n[DRY-RUN] Rollback hecho. Nada se escribió.');
      process.exit(0);
    }
    console.error(e);
    process.exit(1);
  })
  .finally(() => prisma.$disconnect());
