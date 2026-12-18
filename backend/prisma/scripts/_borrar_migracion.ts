/**
 * Borra todos los movimientos de origen=MIGRACION con origenId que empieza
 * con 'gastos-2026#' (son los del importador de la planilla 2026).
 * Útil para re-correr el import limpio cuando quedó data inconsistente.
 */
import { PrismaClient } from '@prisma/client';
const prisma = new PrismaClient();

async function main() {
  const where = {
    origen: 'MIGRACION' as const,
    origenId: { startsWith: 'gastos-2026#' },
  };
  const count = await prisma.movimiento.count({ where });
  console.log(`Encontrados ${count} movimientos de migración gastos-2026.`);

  const movIds = (await prisma.movimiento.findMany({ where, select: { id: true } })).map(
    (m) => m.id,
  );
  // Borrar imputaciones primero (FK), luego movimientos.
  const imp = await prisma.imputacion.deleteMany({
    where: { movimientoId: { in: movIds } },
  });
  console.log(`Borradas ${imp.count} imputaciones.`);

  const mov = await prisma.movimiento.deleteMany({ where });
  console.log(`Borrados ${mov.count} movimientos.`);
}

main()
  .then(() => process.exit(0))
  .catch((e) => {
    console.error(e);
    process.exit(1);
  })
  .finally(() => prisma.$disconnect());
