import { PrismaClient } from '@prisma/client';
const prisma = new PrismaClient();
async function main() {
  const ariel = await prisma.beneficiario.findFirst({ where: { nombre: 'Ariel Barrionuevo' } });
  if (!ariel) throw new Error('no existe Ariel');
  const movsPorCat = await prisma.movimiento.groupBy({
    by: ['categoriaId'],
    where: { beneficiarioId: ariel.id, deletedAt: null },
    _count: true,
    _sum: { monto: true },
  });
  for (const g of movsPorCat) {
    const cat = g.categoriaId ? await prisma.categoriaGasto.findUnique({ where: { id: g.categoriaId } }) : null;
    console.log(`  cat=${cat?.nombre ?? '(null)'} tipo=${cat?.tipo ?? '—'} movs=${g._count} total=$${g._sum.monto?.toString()}`);
  }
  console.log('\nCategoría "Pago a proveedor":');
  const cat = await prisma.categoriaGasto.findFirst({ where: { nombre: { contains: 'Pago a proveedor', mode: 'insensitive' } } });
  if (cat) console.log(`  ${cat.nombre} id=${cat.id.slice(0,8)} tipo=${cat.tipo}`);
  else console.log('  NO EXISTE');
  console.log('\nCategoría "Ariel Barrionuevo":');
  const catAriel = await prisma.categoriaGasto.findFirst({ where: { nombre: 'Ariel Barrionuevo' } });
  if (catAriel) console.log(`  ${catAriel.nombre} id=${catAriel.id.slice(0,8)} tipo=${catAriel.tipo}`);
  else console.log('  NO EXISTE');
}
main().finally(() => prisma.$disconnect());
