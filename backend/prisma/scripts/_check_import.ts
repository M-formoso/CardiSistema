import { PrismaClient } from '@prisma/client';
const prisma = new PrismaClient();
async function main() {
  const movs = await prisma.movimiento.count({
    where: { origen: 'MIGRACION', origenId: { startsWith: 'gastos-2026#' } },
  });
  const totalMov = await prisma.movimiento.aggregate({
    where: { origen: 'MIGRACION', origenId: { startsWith: 'gastos-2026#' } },
    _sum: { monto: true },
  });
  const grupos = await prisma.movimiento.findMany({
    where: { origen: 'MIGRACION', origenId: { startsWith: 'gastos-2026#' } },
    select: { grupoId: true },
    distinct: ['grupoId'],
  });
  const duplicados = await prisma.$queryRaw<Array<{ origenId: string; cnt: bigint }>>`
    SELECT "origenId", COUNT(*) as cnt
    FROM "Movimiento"
    WHERE "origen" = 'MIGRACION' AND "origenId" LIKE 'gastos-2026#%'
    GROUP BY "origenId"
    HAVING COUNT(*) > 1
    LIMIT 5
  `;
  const totalObras = await prisma.obra.count();
  const totalCats = await prisma.categoriaGasto.count();
  const totalBenes = await prisma.beneficiario.count();
  console.log(
    JSON.stringify(
      {
        movsMigracion: movs,
        totalMontoMigracion: totalMov._sum.monto?.toString(),
        gruposUnicos: grupos.length,
        gruposIds: grupos.map((g) => g.grupoId),
        duplicadosSample: duplicados.map((d) => ({
          origenId: d.origenId,
          count: Number(d.cnt),
        })),
        totalObras,
        totalCats,
        totalBenes,
      },
      null,
      2,
    ),
  );
}
main().finally(() => prisma.$disconnect());
