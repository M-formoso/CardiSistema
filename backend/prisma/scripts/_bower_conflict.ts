import { PrismaClient } from '@prisma/client';
const prisma = new PrismaClient();

async function main() {
  const src = await prisma.obra.findUnique({ where: { nombre: 'Bowuer' } });
  const dst = await prisma.obra.findUnique({ where: { nombre: 'Bower' } });
  if (!src || !dst) throw new Error('faltan');

  // Movs con imputación a Bower (dst)
  const impDst = await prisma.imputacion.findMany({
    where: { obraId: dst.id },
    select: { movimientoId: true },
  });
  const movIdsDst = new Set(impDst.map((i) => i.movimientoId));

  // Imputaciones a Bowuer cuyo movimientoId YA está en Bower
  const conflicto = await prisma.imputacion.findMany({
    where: { obraId: src.id, movimientoId: { in: [...movIdsDst] } },
    include: {
      movimiento: {
        select: { id: true, descripcion: true, monto: true, fecha: true, origen: true },
      },
    },
  });
  console.log(`Movimientos en conflicto: ${conflicto.length}`);
  for (const c of conflicto) {
    console.log(
      `  mov ${c.movimiento.id} fecha=${c.movimiento.fecha.toISOString().slice(0, 10)} ` +
        `origen=${c.movimiento.origen} monto=${c.movimiento.monto} desc="${c.movimiento.descripcion}"`,
    );
    const todas = await prisma.imputacion.findMany({
      where: { movimientoId: c.movimientoId },
      include: { obra: { select: { nombre: true } } },
    });
    for (const i of todas) {
      console.log(`    → imp obra=${i.obra.nombre} monto=${i.monto} %=${i.porcentaje}`);
    }
  }
}

main().finally(() => prisma.$disconnect());
