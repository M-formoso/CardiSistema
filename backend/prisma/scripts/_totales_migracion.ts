import { PrismaClient } from '@prisma/client';
const prisma = new PrismaClient();

async function main() {
  // Totales por obra (vía imputaciones)
  const porObra = await prisma.$queryRaw<Array<{ obra: string; count: bigint; total: number }>>`
    SELECT o."nombre" AS obra, COUNT(*)::bigint AS count, SUM(i."monto")::float AS total
    FROM "Imputacion" i
    JOIN "Movimiento" m ON m."id" = i."movimientoId"
    JOIN "Obra" o ON o."id" = i."obraId"
    WHERE m."origen" = 'MIGRACION' AND m."origenId" LIKE 'gastos-2026#%'
    GROUP BY o."nombre"
    ORDER BY total DESC
  `;

  console.log('TOTALES POR OBRA:');
  console.log('Obra'.padEnd(26), 'Movs'.padStart(6), '  Total ARS');
  let suma = 0;
  for (const r of porObra) {
    console.log(
      r.obra.padEnd(26),
      String(r.count).padStart(6),
      '  $' + Number(r.total).toLocaleString('es-AR'),
    );
    suma += Number(r.total);
  }
  console.log('-'.repeat(60));
  console.log('TOTAL general'.padEnd(26), '      ', '  $' + suma.toLocaleString('es-AR'));

  // Totales por mes
  const porMes = await prisma.$queryRaw<Array<{ mes: string; count: bigint; total: number }>>`
    SELECT TO_CHAR(m."fecha", 'YYYY-MM') AS mes, COUNT(*)::bigint AS count, SUM(m."monto")::float AS total
    FROM "Movimiento" m
    WHERE m."origen" = 'MIGRACION' AND m."origenId" LIKE 'gastos-2026#%'
    GROUP BY mes
    ORDER BY mes
  `;
  console.log('\nTOTALES POR MES:');
  for (const r of porMes) {
    console.log(
      r.mes.padEnd(10),
      String(r.count).padStart(6),
      '  $' + Number(r.total).toLocaleString('es-AR'),
    );
  }

  // Saldo caja efectivo
  const caja = await prisma.caja.findFirst({
    where: { nombre: { contains: 'Efectivo', mode: 'insensitive' } },
    select: { id: true, nombre: true, saldoInicial: true },
  });
  if (caja) {
    const agr = await prisma.$queryRaw<Array<{ ingresos: number; egresos: number }>>`
      SELECT
        COALESCE(SUM(CASE WHEN "tipo" = 'INGRESO' THEN "monto" ELSE 0 END)::float, 0) AS ingresos,
        COALESCE(SUM(CASE WHEN "tipo" = 'EGRESO' THEN "monto" ELSE 0 END)::float, 0) AS egresos
      FROM "Movimiento"
      WHERE "cajaId" = ${caja.id} AND "estado" = 'CONFIRMADO' AND "deletedAt" IS NULL
    `;
    const saldo =
      Number(caja.saldoInicial) + Number(agr[0].ingresos) - Number(agr[0].egresos);
    console.log('\nSALDO CAJA EFECTIVO:');
    console.log('  Saldo inicial     $' + Number(caja.saldoInicial).toLocaleString('es-AR'));
    console.log('  + Ingresos        $' + Number(agr[0].ingresos).toLocaleString('es-AR'));
    console.log('  - Egresos         $' + Number(agr[0].egresos).toLocaleString('es-AR'));
    console.log('  = Saldo actual    $' + saldo.toLocaleString('es-AR'));
  }
}

main().finally(() => prisma.$disconnect());
