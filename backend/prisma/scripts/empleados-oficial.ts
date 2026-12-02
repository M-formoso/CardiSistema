/**
 * Carga/actualiza la nómina oficial de empleados desde el Excel que pasó
 * Mateo el 2/12. Matchea por apellido con los apodos ya cargados y les
 * agrega CUIT, DNI (derivado), empresa, fecha de ingreso, fecha de
 * nacimiento y género.
 *
 * Reglas:
 * - Si el empleado oficial ya tiene nombre completo cargado (ej. BANEGA),
 *   solo actualiza datos faltantes.
 * - Si existe un apodo que matchea por apellido, RENOMBRA al nombre oficial
 *   y le suma los datos.
 * - Si no hay match, CREA el empleado nuevo.
 * - NO borra nada: los apodos que no matchean quedan activos (tienen
 *   movimientos históricos asociados).
 *
 * Uso:
 *   # Dry-run:
 *   pnpm --filter @cardi/backend exec ts-node \
 *     prisma/scripts/empleados-oficial.ts --dry-run
 *
 *   # Aplicar:
 *   pnpm --filter @cardi/backend exec ts-node \
 *     prisma/scripts/empleados-oficial.ts
 */
import { PrismaClient, TipoBeneficiario } from '@prisma/client';

const DRY_RUN = process.argv.includes('--dry-run');

// =================== DATOS DEL EXCEL ===================

type Oficial = {
  nombre: string;
  cuit: string; // "20-XXXXXXXX-X"
  empresa: 'Cardi SAS' | 'Picardi';
  fechaIngreso: string; // ISO yyyy-MM-dd
  fechaNacimiento?: string; // ISO
  genero?: 'M' | 'F';
  /** Apodo esperado en DB (para hacer matching). Si existe uno con este
   *  nombre exacto o que contenga el apellido en mayúsculas/minúsculas,
   *  se renombra y se actualiza. */
  apodoDb?: string;
};

const CARDI_SAS: Oficial[] = [
  { nombre: 'BANEGA ADRIAN RODOLFO', cuit: '20-20998944-2', empresa: 'Cardi SAS', fechaIngreso: '2026-03-01', fechaNacimiento: '1969-10-30', genero: 'M' },
  { nombre: 'BARRIONUEVO JOSE LUIS', cuit: '20-22413829-7', empresa: 'Cardi SAS', fechaIngreso: '2026-03-01', fechaNacimiento: '1971-09-25', genero: 'M' },
  { nombre: 'CALDERON DIEGO LEANDRO', cuit: '20-36240309-0', empresa: 'Cardi SAS', fechaIngreso: '2026-08-01' },
  { nombre: 'CUELLO CARLOS MOISE', cuit: '20-26313520-3', empresa: 'Cardi SAS', fechaIngreso: '2026-05-01', apodoDb: 'Carlos Moises' },
  { nombre: 'DELLA VEDOVA CRISTIAN FEDERICO', cuit: '24-41001182-0', empresa: 'Cardi SAS', fechaIngreso: '2026-08-01' },
  { nombre: 'ERCORECA BRIAN EZEQUIEL', cuit: '23-41098601-9', empresa: 'Cardi SAS', fechaIngreso: '2026-07-01', apodoDb: 'Brian' },
  { nombre: 'GOMEZ PAVON DARIO EFRAIN', cuit: '23-32772982-9', empresa: 'Cardi SAS', fechaIngreso: '2026-07-01', genero: 'M', apodoDb: 'Dario Gomez' },
  { nombre: 'GONZALEZ LUCIANO DAVID', cuit: '20-46031541-8', empresa: 'Cardi SAS', fechaIngreso: '2026-05-01', apodoDb: 'Gonzalez' },
  { nombre: 'LEONARDO BENJAMIN FERNANDEZ', cuit: '20-35190614-7', empresa: 'Cardi SAS', fechaIngreso: '2026-03-01', fechaNacimiento: '1990-05-21', genero: 'M', apodoDb: 'Fernandez Leonardo' },
  { nombre: 'MOLINA CARLOS MARTIN', cuit: '20-26514021-2', empresa: 'Cardi SAS', fechaIngreso: '2026-03-01', fechaNacimiento: '1978-04-02', genero: 'M' },
  { nombre: 'NAVARRETE CRISTIAN MANUEL', cuit: '20-40029661-9', empresa: 'Cardi SAS', fechaIngreso: '2026-07-01', apodoDb: 'Navarrete Cristian' },
  { nombre: 'PAEZ JUAN DE DIOS', cuit: '20-35182715-8', empresa: 'Cardi SAS', fechaIngreso: '2026-05-01', apodoDb: 'Paez' },
  { nombre: 'QUINTEROS OVIEDO ALEJANDRO GONZALEZ', cuit: '20-44900650-0', empresa: 'Cardi SAS', fechaIngreso: '2026-07-01' },
  { nombre: 'RAMOS NATANAEL LEMUEL', cuit: '20-41001299-6', empresa: 'Cardi SAS', fechaIngreso: '2026-08-01' },
  { nombre: 'REARTE JORGE ANDRES', cuit: '20-40029622-8', empresa: 'Cardi SAS', fechaIngreso: '2026-08-01' },
  { nombre: 'TRIVIÑO FACUNDO SEBASTIAN', cuit: '20-45964801-2', empresa: 'Cardi SAS', fechaIngreso: '2026-07-01' },
];

const PICARDI: Oficial[] = [
  { nombre: 'IRUSTA MATIAS EZEQUIEL', cuit: '23-43694515-9', empresa: 'Picardi', fechaIngreso: '2026-01-01', apodoDb: 'Irusta Matias' },
  { nombre: 'LUCERO JUAN JOSE', cuit: '20-23460151-3', empresa: 'Picardi', fechaIngreso: '2026-01-01' },
  { nombre: 'ORODAZ JOSE AGUSTIN', cuit: '20-41626077-0', empresa: 'Picardi', fechaIngreso: '2026-01-01', apodoDb: 'Orodaz' },
  { nombre: 'PIZZA JORGE ADRIAN', cuit: '20-27172700-4', empresa: 'Picardi', fechaIngreso: '2026-01-01', apodoDb: 'Pizza' },
  { nombre: 'SALAS GUILLERMO ARIEL', cuit: '20-27545517-3', empresa: 'Picardi', fechaIngreso: '2026-01-01', apodoDb: 'Guillermo' },
];

const TODOS = [...CARDI_SAS, ...PICARDI];

// Normalizar: lowercase + sin tildes + colapsar espacios
function norm(s: string): string {
  return s
    .toLowerCase()
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .replace(/\s+/g, ' ')
    .trim();
}

/** Extrae DNI del CUIT: "20-20998944-2" → "20998944" */
function dniDeCuit(cuit: string): string {
  return cuit.replace(/-/g, '').slice(2, 10);
}

// =================== Main ===================

async function main() {
  const prisma = new PrismaClient();
  console.log(`[empleados-oficial] Modo: ${DRY_RUN ? 'DRY-RUN' : 'ESCRITURA EN DB'}`);

  try {
    // 1. Cargar empresas
    const empresas = await prisma.empresa.findMany();
    const empresaId = new Map(empresas.map((e) => [e.nombre, e.id]));
    for (const nombre of ['Cardi SAS', 'Picardi']) {
      if (!empresaId.has(nombre)) {
        if (DRY_RUN) {
          console.log(`  [CREATE] Empresa "${nombre}"`);
        } else {
          const e = await prisma.empresa.create({ data: { nombre } });
          empresaId.set(nombre, e.id);
        }
      }
    }

    // 2. Cargar empleados actuales
    const empleados = await prisma.beneficiario.findMany({
      where: { tipo: TipoBeneficiario.EMPLEADO, activo: true },
      include: { legajo: true },
    });
    const porApellidoKey = new Map<string, typeof empleados[number]>();
    const porNombreExacto = new Map<string, typeof empleados[number]>();
    for (const e of empleados) {
      porNombreExacto.set(norm(e.nombre), e);
      // Key por apellido (primera palabra del nombre oficial, o "apellido Nombre")
      const words = norm(e.nombre).split(' ');
      if (words.length > 0) {
        porApellidoKey.set(words[0], e);
      }
    }

    // 3. Resolver matching
    let aCrear = 0;
    let aActualizar = 0;
    let aRenombrar = 0;

    for (const of_ of TODOS) {
      const key = norm(of_.nombre);
      let match: typeof empleados[number] | undefined;

      // Match 1: nombre exacto ya cargado (ej. BANEGA)
      match = porNombreExacto.get(key);

      // Match 2: apodo esperado en DB
      if (!match && of_.apodoDb) {
        match = porNombreExacto.get(norm(of_.apodoDb));
      }

      // Match 3: por apellido (primera palabra del nombre oficial)
      if (!match) {
        const apellido = norm(of_.nombre).split(' ')[0];
        const porApe = empleados.find((e) => norm(e.nombre).split(' ').includes(apellido));
        if (porApe) match = porApe;
      }

      if (match) {
        if (norm(match.nombre) !== key) {
          console.log(`  [RENAME] "${match.nombre}" → "${of_.nombre}"  (+ CUIT ${of_.cuit}, empresa ${of_.empresa})`);
          aRenombrar++;
        } else {
          console.log(`  [UPDATE] ${of_.nombre}  (+ datos)`);
          aActualizar++;
        }
      } else {
        console.log(`  [CREATE] ${of_.nombre}  (CUIT ${of_.cuit}, empresa ${of_.empresa})`);
        aCrear++;
      }
    }

    console.log(`\n  Total: ${aCrear} crear · ${aActualizar} actualizar · ${aRenombrar} renombrar`);

    // 4. Empleados en DB que no matchean (informativo)
    const apodosOficialSet = new Set<string>();
    for (const o of TODOS) {
      apodosOficialSet.add(norm(o.nombre));
      if (o.apodoDb) apodosOficialSet.add(norm(o.apodoDb));
    }
    const sinMatch = empleados.filter((e) => {
      const n = norm(e.nombre);
      if (apodosOficialSet.has(n)) return false;
      // Si tiene matcheado por apellido primero, también excluir
      const matchesSomeOf = TODOS.some((o) => {
        if (o.apodoDb && norm(o.apodoDb) === n) return true;
        const apellido = norm(o.nombre).split(' ')[0];
        return norm(e.nombre).split(' ').includes(apellido);
      });
      return !matchesSomeOf;
    });
    console.log(`\n  Empleados existentes SIN match en Excel (quedan activos como están): ${sinMatch.length}`);
    for (const e of sinMatch) {
      console.log(`    - ${e.nombre}`);
    }

    if (DRY_RUN) {
      console.log('\n[empleados-oficial] Dry-run completado. Corré sin --dry-run para aplicar.');
      return;
    }

    // ================= APLICAR =================
    console.log('\n[empleados-oficial] APLICANDO...');

    for (const of_ of TODOS) {
      const empId = empresaId.get(of_.empresa)!;
      const key = norm(of_.nombre);

      // Refresh match (por si ya fue actualizado en esta misma corrida)
      const empleadosActual = await prisma.beneficiario.findMany({
        where: { tipo: TipoBeneficiario.EMPLEADO },
        include: { legajo: true },
      });
      let match = empleadosActual.find((e) => norm(e.nombre) === key);
      if (!match && of_.apodoDb) {
        const apodo = norm(of_.apodoDb);
        match = empleadosActual.find((e) => norm(e.nombre) === apodo);
      }
      if (!match) {
        const apellido = norm(of_.nombre).split(' ')[0];
        match = empleadosActual.find((e) => norm(e.nombre).split(' ').includes(apellido));
      }

      if (match) {
        // Renombrar + actualizar beneficiario
        await prisma.beneficiario.update({
          where: { id: match.id },
          data: {
            nombre: of_.nombre,
            cuitCuil: of_.cuit,
          },
        });
        // Upsert legajo
        if (match.legajo) {
          await prisma.empleadoLegajo.update({
            where: { id: match.legajo.id },
            data: {
              empresaId: empId,
              dni: dniDeCuit(of_.cuit),
              fechaIngreso: new Date(of_.fechaIngreso + 'T12:00:00'),
              fechaNacimiento: of_.fechaNacimiento
                ? new Date(of_.fechaNacimiento + 'T12:00:00')
                : null,
              genero: of_.genero ?? null,
            },
          });
        } else {
          await prisma.empleadoLegajo.create({
            data: {
              beneficiarioId: match.id,
              empresaId: empId,
              dni: dniDeCuit(of_.cuit),
              fechaIngreso: new Date(of_.fechaIngreso + 'T12:00:00'),
              fechaNacimiento: of_.fechaNacimiento
                ? new Date(of_.fechaNacimiento + 'T12:00:00')
                : null,
              genero: of_.genero ?? null,
            },
          });
        }
        console.log(`  ✓ ${of_.nombre}`);
      } else {
        // Crear nuevo
        const b = await prisma.beneficiario.create({
          data: {
            nombre: of_.nombre,
            tipo: TipoBeneficiario.EMPLEADO,
            cuitCuil: of_.cuit,
            activo: true,
          },
        });
        await prisma.empleadoLegajo.create({
          data: {
            beneficiarioId: b.id,
            empresaId: empId,
            dni: dniDeCuit(of_.cuit),
            fechaIngreso: new Date(of_.fechaIngreso + 'T12:00:00'),
            fechaNacimiento: of_.fechaNacimiento
              ? new Date(of_.fechaNacimiento + 'T12:00:00')
              : null,
            genero: of_.genero ?? null,
          },
        });
        console.log(`  + ${of_.nombre} (creado)`);
      }
    }

    console.log('\n[empleados-oficial] LISTO.');
  } finally {
    await prisma.$disconnect();
  }
}

main()
  .then(() => process.exit(0))
  .catch((err) => {
    console.error('\n[empleados-oficial] Error:', err);
    process.exit(1);
  });
