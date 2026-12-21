/**
 * Pasa a la obra General los egresos que quedaron repartidos en partes
 * iguales entre todas las obras (el formulario de egreso tipo "General" lo
 * hacía solo hasta el fix 43032e0). Cardi no prorratea gastos generales:
 * van enteros a la obra General.
 *
 * Detecta un movimiento como "repartido automático" cuando:
 *   - tiene al menos --min imputaciones (default 8), y
 *   - cada imputación es un múltiplo entero de la más chica (partes iguales;
 *     el múltiplo cubre obras unificadas después, ej. Bower con doble parte).
 * Incluye reversas y anulados para que el gasto por obra siga cerrando.
 *
 * Uso:
 *   pnpm exec ts-node prisma/scripts/general-desrepartir.ts --dry-run
 *   pnpm exec ts-node prisma/scripts/general-desrepartir.ts --execute
 *   (opcional) --min 10   ·   --solo <movimientoId,movimientoId>
 */
import { Prisma, PrismaClient } from '@prisma/client';

const prisma = new PrismaClient();

function arg(flag: string): string | null {
  const idx = process.argv.indexOf(flag);
  if (idx < 0 || idx + 1 >= process.argv.length) return null;
  return process.argv[idx + 1];
}

function esRepartoIgual(montos: Prisma.Decimal[]): boolean {
  const min = montos.reduce((a, b) => (b.lt(a) ? b : a));
  if (min.lte(0)) return false;
  // Tolerancia de redondeo: la última línea absorbe centavos.
  const tolerancia = new Prisma.Decimal('0.05').times(montos.length);
  return montos.every((m) => {
    const veces = m.div(min).toDecimalPlaces(0);
    return veces.gte(1) && m.minus(min.times(veces)).abs().lte(tolerancia);
  });
}

async function main() {
  const execute = process.argv.includes('--execute');
  const minImputaciones = Number(arg('--min') ?? 8);
  const solo = arg('--solo')?.split(',').map((s) => s.trim()).filter(Boolean);

  const general = await prisma.obra.findFirst({
    where: { tipo: 'GENERAL', activo: true },
    orderBy: { createdAt: 'asc' },
  });
  if (!general) throw new Error('No hay obra GENERAL activa');
  console.log(`Obra General: "${general.nombre}" id=${general.id}`);
  console.log(execute ? 'MODO: EJECUTAR' : 'MODO: DRY-RUN (no cambia nada)');

  const candidatos = await prisma.movimiento.findMany({
    where: {
      ...(solo?.length ? { id: { in: solo } } : {}),
      imputaciones: { some: {} },
    },
    include: {
      imputaciones: { include: { obra: { select: { nombre: true } } } },
      categoria: { select: { nombre: true } },
      caja: { select: { nombre: true } },
    },
    orderBy: { fecha: 'asc' },
  });

  const aCorregir = candidatos.filter(
    (m) =>
      m.imputaciones.length >= minImputaciones &&
      esRepartoIgual(m.imputaciones.map((i) => i.monto)),
  );

  console.log(`\nMovimientos a pasar a General: ${aCorregir.length}`);
  let total = new Prisma.Decimal(0);
  for (const m of aCorregir) {
    total = total.plus(m.monto);
    console.log(
      [
        m.fecha.toISOString().slice(0, 10),
        m.tipo.padEnd(8),
        m.estado.padEnd(10),
        `$${m.monto.toFixed(2)}`.padStart(16),
        `${m.imputaciones.length} obras`,
        m.caja?.nombre ?? '',
        m.categoria?.nombre ?? '',
        (m.descripcion ?? '').slice(0, 40),
        m.id,
      ].join(' | '),
    );
  }
  console.log(`Total movido a General: $${total.toFixed(2)}`);

  if (!execute) {
    console.log('\nDry-run: no se cambió nada. Corré con --execute para aplicar.');
    return;
  }

  for (const m of aCorregir) {
    await prisma.$transaction(async (tx) => {
      await tx.imputacion.deleteMany({ where: { movimientoId: m.id } });
      await tx.imputacion.create({
        data: {
          movimientoId: m.id,
          obraId: general.id,
          monto: m.monto,
          porcentaje: new Prisma.Decimal(100),
        },
      });
      await tx.auditLog.create({
        data: {
          accion: 'ACTUALIZAR',
          entidad: 'Movimiento',
          entidadId: m.id,
          antes: {
            imputaciones: m.imputaciones.map((i) => ({
              obra: i.obra.nombre,
              monto: i.monto.toFixed(2),
            })),
          },
          despues: { imputaciones: [{ obra: general.nombre, monto: m.monto.toFixed(2) }] },
          observacion: 'Script general-desrepartir: gasto general imputado entero a General',
        },
      });
    });
  }
  console.log(`\nListo: ${aCorregir.length} movimientos pasados a General.`);
}

main()
  .catch((e) => {
    console.error(e);
    process.exit(1);
  })
  .finally(() => prisma.$disconnect());
