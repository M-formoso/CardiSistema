-- Jornales por zona de empleados — reunión Marcelo 2026-12-17.
-- Caso: operarios que cobran distinto según la zona de trabajo (ej. Interior).
-- El jornal "normal" sigue en EmpleadoLegajo.jornal; las zonas son
-- alternativas que el usuario elige al cargar la certificación.

CREATE TABLE IF NOT EXISTS "EmpleadoJornalZona" (
  "id" TEXT NOT NULL,
  "legajoId" TEXT NOT NULL,
  "nombre" TEXT NOT NULL,
  "monto" DECIMAL(14, 2) NOT NULL,
  "valorHoraExtra" DECIMAL(14, 2),
  "moneda" "Moneda" NOT NULL DEFAULT 'ARS',
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" TIMESTAMP(3) NOT NULL,
  CONSTRAINT "EmpleadoJornalZona_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX IF NOT EXISTS "EmpleadoJornalZona_legajoId_nombre_key"
  ON "EmpleadoJornalZona"("legajoId", "nombre");

CREATE INDEX IF NOT EXISTS "EmpleadoJornalZona_legajoId_idx"
  ON "EmpleadoJornalZona"("legajoId");

DO $$ BEGIN
  ALTER TABLE "EmpleadoJornalZona" ADD CONSTRAINT "EmpleadoJornalZona_legajoId_fkey"
    FOREIGN KEY ("legajoId") REFERENCES "EmpleadoLegajo"("id") ON DELETE CASCADE ON UPDATE CASCADE;
EXCEPTION WHEN duplicate_object THEN null; END $$;
