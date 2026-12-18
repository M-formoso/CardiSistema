/**
 * Merge de obras duplicadas: mueve todo lo que apunta a SRC → DST y
 * elimina SRC. Si un movimiento tenía imputación a ambas obras (unique
 * [movimientoId, obraId]), suma el monto de SRC a la de DST antes de mover.
 *
 * Uso:
 *   pnpm exec ts-node prisma/scripts/_obra_merge.ts --from "Mont Petit" --to "Mon Petit" --dry-run
 *   pnpm exec ts-node prisma/scripts/_obra_merge.ts --from "Mont Petit" --to "Mon Petit" --execute
 */
import { PrismaClient } from '@prisma/client';
const prisma = new PrismaClient();

function arg(flag: string): string | null {
  const idx = process.argv.indexOf(flag);
  if (idx < 0 || idx + 1 >= process.argv.length) return null;
  return process.argv[idx + 1];
}

async function main() {
  const from = arg('--from');
  const to = arg('--to');
  const execute = process.argv.includes('--execute');
  if (!from || !to) {
    console.error('Uso: --from "<nombre src>" --to "<nombre dst>" [--dry-run | --execute]');
    process.exit(1);
  }

  const src = await prisma.obra.findUnique({ where: { nombre: from } });
  const dst = await prisma.obra.findUnique({ where: { nombre: to } });
  if (!src) throw new Error(`No existe la obra "${from}"`);
  if (!dst) throw new Error(`No existe la obra "${to}"`);
  if (src.id === dst.id) throw new Error('Son la misma obra');

  console.log(`SRC "${from}" id=${src.id}  →  DST "${to}" id=${dst.id}`);

  await prisma.$transaction(async (tx) => {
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

    console.log(`  Eliminando obra "${from}" …`);
    await tx.obra.delete({ where: { id: src.id } });
    console.log(`  ✓ Obra "${from}" eliminada.`);

    if (!execute) {
      console.log('\n[DRY-RUN] Lanzando rollback…');
      throw new Error('__dry_run_rollback__');
    }
  }, { timeout: 60000, maxWait: 10000 });

  if (execute) {
    const impTotal = await prisma.imputacion.count({ where: { obraId: dst.id } });
    console.log(`\n✓ Merge completo. Imputaciones totales en "${to}": ${impTotal}`);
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
