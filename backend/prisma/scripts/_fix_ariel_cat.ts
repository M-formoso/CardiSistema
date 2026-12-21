/**
 * Unifica los movs del beneficiario "Ariel Barrionuevo" bajo la categoría
 * "Pago a proveedor" (los 12 que estaban con categoría "Ariel Barrionuevo"
 * se mueven; el 1 que ya estaba bien se queda). Después borra la categoría
 * "Ariel Barrionuevo" que queda sin uso.
 *
 * Reportado Marcelo 2026-12-21: en el gráfico "Gasto por categoría" de la
 * obra aparecían 2 slices para la misma persona.
 */
import { PrismaClient } from '@prisma/client';
const prisma = new PrismaClient();

async function main() {
  const execute = process.argv.includes('--execute');

  const bene = await prisma.beneficiario.findFirst({ where: { nombre: 'Ariel Barrionuevo' } });
  if (!bene) throw new Error('No existe beneficiario Ariel Barrionuevo');

  const catAriel = await prisma.categoriaGasto.findFirst({ where: { nombre: 'Ariel Barrionuevo' } });
  const catProv = await prisma.categoriaGasto.findFirst({ where: { nombre: 'Pago a proveedor' } });
  if (!catProv) throw new Error('No existe categoría "Pago a proveedor"');
  if (!catAriel) {
    console.log('No hay categoría "Ariel Barrionuevo", nada que migrar.');
    return;
  }

  const movs = await prisma.movimiento.count({
    where: { beneficiarioId: bene.id, categoriaId: catAriel.id, deletedAt: null },
  });
  console.log(`Movimientos a mover: ${movs}`);
  console.log(`  FROM categoría "${catAriel.nombre}" (tipo ${catAriel.tipo})`);
  console.log(`  TO   categoría "${catProv.nombre}" (tipo ${catProv.tipo})`);

  if (!execute) {
    console.log('\n[DRY-RUN] Agregá --execute para escribir.');
    return;
  }

  const upd = await prisma.movimiento.updateMany({
    where: { beneficiarioId: bene.id, categoriaId: catAriel.id },
    data: { categoriaId: catProv.id },
  });
  console.log(`✓ ${upd.count} movimientos reasignados a "Pago a proveedor".`);

  // ¿Quedó alguien más usando la categoría "Ariel Barrionuevo"?
  const otros = await prisma.movimiento.count({ where: { categoriaId: catAriel.id } });
  if (otros === 0) {
    await prisma.categoriaGasto.delete({ where: { id: catAriel.id } });
    console.log(`✓ Categoría "Ariel Barrionuevo" eliminada (quedó sin uso).`);
  } else {
    console.log(`⚠ La categoría "Ariel Barrionuevo" todavía tiene ${otros} movs de otros benef. No se elimina.`);
  }
}

main().finally(() => prisma.$disconnect());
