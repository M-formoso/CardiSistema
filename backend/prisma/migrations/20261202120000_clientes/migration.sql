-- Reunión Dani 2/12: agregar entidad Cliente y relación opcional Obra → Cliente
-- Idempotente: se puede correr sobre una DB donde ya se aplicó parcialmente.

-- 1. Crear tabla Cliente
CREATE TABLE IF NOT EXISTS "Cliente" (
  "id" TEXT NOT NULL,
  "nombre" TEXT NOT NULL,
  "cuitCuil" TEXT,
  "contacto" TEXT,
  "observaciones" TEXT,
  "activo" BOOLEAN NOT NULL DEFAULT true,
  "createdById" TEXT,
  "updatedById" TEXT,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" TIMESTAMP(3) NOT NULL,
  CONSTRAINT "Cliente_pkey" PRIMARY KEY ("id")
);

-- 2. Índices + unique
CREATE UNIQUE INDEX IF NOT EXISTS "Cliente_nombre_key" ON "Cliente"("nombre");
CREATE INDEX IF NOT EXISTS "Cliente_activo_idx" ON "Cliente"("activo");
CREATE INDEX IF NOT EXISTS "Cliente_nombre_idx" ON "Cliente"("nombre");

-- 3. Foreign keys de auditoría
DO $$ BEGIN
  ALTER TABLE "Cliente"
    ADD CONSTRAINT "Cliente_createdById_fkey"
    FOREIGN KEY ("createdById") REFERENCES "Usuario"("id") ON DELETE SET NULL ON UPDATE CASCADE;
EXCEPTION WHEN duplicate_object THEN null; END $$;

DO $$ BEGIN
  ALTER TABLE "Cliente"
    ADD CONSTRAINT "Cliente_updatedById_fkey"
    FOREIGN KEY ("updatedById") REFERENCES "Usuario"("id") ON DELETE SET NULL ON UPDATE CASCADE;
EXCEPTION WHEN duplicate_object THEN null; END $$;

-- 4. Agregar columna clienteId a Obra
ALTER TABLE "Obra" ADD COLUMN IF NOT EXISTS "clienteId" TEXT;

CREATE INDEX IF NOT EXISTS "Obra_clienteId_idx" ON "Obra"("clienteId");

DO $$ BEGIN
  ALTER TABLE "Obra"
    ADD CONSTRAINT "Obra_clienteId_fkey"
    FOREIGN KEY ("clienteId") REFERENCES "Cliente"("id") ON DELETE SET NULL ON UPDATE CASCADE;
EXCEPTION WHEN duplicate_object THEN null; END $$;
