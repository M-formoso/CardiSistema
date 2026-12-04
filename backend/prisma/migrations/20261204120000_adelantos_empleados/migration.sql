-- Adelantos a empleados: egresos sueltos desde Billetera con concepto de
-- liquidación (viático, boleto, bono, sueldo, etc.). Nacen PENDIENTE desde un
-- Movimiento (egreso) y se marcan APLICADO cuando se incluyen en la liquidación
-- semanal del empleado como línea `pagadoFuera=true`.

-- 1) Enum de estado
DO $$ BEGIN
  CREATE TYPE "EstadoAdelantoEmpleado" AS ENUM ('PENDIENTE', 'APLICADO', 'ANULADO');
EXCEPTION WHEN duplicate_object THEN null; END $$;

-- 1b) Nuevo origen para marcar egresos que originan un adelanto
ALTER TYPE "OrigenMovimiento" ADD VALUE IF NOT EXISTS 'ADELANTO';

-- 2) Columna pagadoFuera en LiquidacionItemConcepto (línea informativa que no
--    suma al "a pagar" del recibo)
ALTER TABLE "LiquidacionItemConcepto"
  ADD COLUMN IF NOT EXISTS "pagadoFuera" BOOLEAN NOT NULL DEFAULT false;

-- 3) Tabla AdelantoEmpleado
CREATE TABLE IF NOT EXISTS "AdelantoEmpleado" (
  "id" TEXT NOT NULL,
  "beneficiarioId" TEXT NOT NULL,
  "fecha" DATE NOT NULL,
  "tipoConcepto" "TipoConceptoLiquidacion" NOT NULL,
  "monto" DECIMAL(14,2) NOT NULL,
  "moneda" "Moneda" NOT NULL DEFAULT 'ARS',
  "obraId" TEXT,
  "descripcion" TEXT,
  "movimientoId" TEXT NOT NULL,
  "estado" "EstadoAdelantoEmpleado" NOT NULL DEFAULT 'PENDIENTE',
  "liquidacionItemConceptoId" TEXT,
  "createdById" TEXT,
  "updatedById" TEXT,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" TIMESTAMP(3) NOT NULL,
  CONSTRAINT "AdelantoEmpleado_pkey" PRIMARY KEY ("id")
);

-- 4) Unique indexes (movimiento 1:1 adelanto; concepto 1:1 adelanto cuando se aplica)
CREATE UNIQUE INDEX IF NOT EXISTS "AdelantoEmpleado_movimientoId_key"
  ON "AdelantoEmpleado"("movimientoId");

CREATE UNIQUE INDEX IF NOT EXISTS "AdelantoEmpleado_liquidacionItemConceptoId_key"
  ON "AdelantoEmpleado"("liquidacionItemConceptoId");

-- 5) Índices de consulta
CREATE INDEX IF NOT EXISTS "AdelantoEmpleado_beneficiarioId_estado_idx"
  ON "AdelantoEmpleado"("beneficiarioId", "estado");

CREATE INDEX IF NOT EXISTS "AdelantoEmpleado_fecha_idx"
  ON "AdelantoEmpleado"("fecha");

-- 6) Foreign keys
DO $$ BEGIN
  ALTER TABLE "AdelantoEmpleado"
    ADD CONSTRAINT "AdelantoEmpleado_beneficiarioId_fkey"
    FOREIGN KEY ("beneficiarioId") REFERENCES "Beneficiario"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
EXCEPTION WHEN duplicate_object THEN null; END $$;

DO $$ BEGIN
  ALTER TABLE "AdelantoEmpleado"
    ADD CONSTRAINT "AdelantoEmpleado_movimientoId_fkey"
    FOREIGN KEY ("movimientoId") REFERENCES "Movimiento"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
EXCEPTION WHEN duplicate_object THEN null; END $$;

DO $$ BEGIN
  ALTER TABLE "AdelantoEmpleado"
    ADD CONSTRAINT "AdelantoEmpleado_obraId_fkey"
    FOREIGN KEY ("obraId") REFERENCES "Obra"("id") ON DELETE SET NULL ON UPDATE CASCADE;
EXCEPTION WHEN duplicate_object THEN null; END $$;

DO $$ BEGIN
  ALTER TABLE "AdelantoEmpleado"
    ADD CONSTRAINT "AdelantoEmpleado_liquidacionItemConceptoId_fkey"
    FOREIGN KEY ("liquidacionItemConceptoId") REFERENCES "LiquidacionItemConcepto"("id") ON DELETE SET NULL ON UPDATE CASCADE;
EXCEPTION WHEN duplicate_object THEN null; END $$;

DO $$ BEGIN
  ALTER TABLE "AdelantoEmpleado"
    ADD CONSTRAINT "AdelantoEmpleado_createdById_fkey"
    FOREIGN KEY ("createdById") REFERENCES "Usuario"("id") ON DELETE SET NULL ON UPDATE CASCADE;
EXCEPTION WHEN duplicate_object THEN null; END $$;

DO $$ BEGIN
  ALTER TABLE "AdelantoEmpleado"
    ADD CONSTRAINT "AdelantoEmpleado_updatedById_fkey"
    FOREIGN KEY ("updatedById") REFERENCES "Usuario"("id") ON DELETE SET NULL ON UPDATE CASCADE;
EXCEPTION WHEN duplicate_object THEN null; END $$;
