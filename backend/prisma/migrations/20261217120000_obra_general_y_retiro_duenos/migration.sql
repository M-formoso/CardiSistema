-- Asegura que exista la obra "General" (tipo GENERAL) y la categoría
-- "Retiro de dueños" (tipo GENERAL). Reunión Marcelo 2026-12-17.
--
-- Idempotente: si ya existe una obra tipo GENERAL activa, no se crea otra.
-- Si ya existe la categoría con código RET_DUE, no se duplica.
--
-- Los egresos sin obra explícita quedan imputados por defecto a la primera
-- obra tipo GENERAL activa (ver movimientos.service.ts).

INSERT INTO "Obra" ("id", "nombre", "tipo", "estado", "activo", "createdAt", "updatedAt")
SELECT gen_random_uuid(), 'General', 'GENERAL', 'ACTIVA', true, NOW(), NOW()
WHERE NOT EXISTS (
  SELECT 1 FROM "Obra" WHERE "tipo" = 'GENERAL' AND "activo" = true
);

INSERT INTO "CategoriaGasto" (
  "id", "codigo", "nombre", "orden", "tipo", "activo",
  "vinculadaVehiculo", "createdAt", "updatedAt"
)
SELECT gen_random_uuid(), 'RET_DUE', 'Retiro de dueños', 101, 'GENERAL',
       true, false, NOW(), NOW()
WHERE NOT EXISTS (
  SELECT 1 FROM "CategoriaGasto" WHERE "codigo" = 'RET_DUE'
);
