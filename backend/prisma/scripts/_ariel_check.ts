import { PrismaClient } from '@prisma/client';
const prisma = new PrismaClient();
async function main() {
  const candidatos = await prisma.beneficiario.findMany({
    where: { nombre: { contains: 'Ariel', mode: 'insensitive' } },
    select: { id: true, nombre: true, tipo: true, activo: true, createdAt: true },
    orderBy: { createdAt: 'asc' },
  });
  for (const b of candidatos) {
    const movs = await prisma.movimiento.count({ where: { beneficiarioId: b.id } });
    console.log(`  ${b.nombre.padEnd(30)} id=${b.id.slice(0,8)} tipo=${b.tipo} activo=${b.activo}  movs=${movs}  creado=${b.createdAt.toISOString().slice(0,10)}`);
  }
}
main().finally(() => prisma.$disconnect());
