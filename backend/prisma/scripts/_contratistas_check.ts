import { PrismaClient } from '@prisma/client';
const prisma = new PrismaClient();
// Contratistas que mi importer esperaba crear con tipo CONTRATISTA.
const ESPERADOS = ['Leo','Jonas','Paez','Johnny Maldonado','Diego Pintor','Sotelo','Ariel Barrionuevo','Ivan','Momo','Matias Oyola'];
async function main() {
  for (const nombre of ESPERADOS) {
    const b = await prisma.beneficiario.findFirst({ where: { nombre }, select: { id: true, nombre: true, tipo: true, activo: true } });
    if (!b) { console.log(`  ${nombre.padEnd(25)} — NO EXISTE`); continue; }
    const movs = await prisma.movimiento.count({ where: { beneficiarioId: b.id } });
    const marker = b.tipo === 'CONTRATISTA' ? '✓' : '⚠';
    console.log(`  ${marker} ${nombre.padEnd(25)} tipo=${b.tipo.padEnd(18)} movs=${movs}`);
  }
}
main().finally(() => prisma.$disconnect());
