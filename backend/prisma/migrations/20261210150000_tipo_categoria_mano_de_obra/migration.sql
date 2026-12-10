-- D11 (acta 2026-12-10): renombrar TipoCategoria.EMPLEADO → MANO_DE_OBRA.
-- Idempotente: solo renombra si el valor viejo existe y el nuevo no.

DO $$
BEGIN
  IF EXISTS (
    SELECT 1 FROM pg_type t
    JOIN pg_enum e ON e.enumtypid = t.oid
    WHERE t.typname = 'TipoCategoria' AND e.enumlabel = 'EMPLEADO'
  ) AND NOT EXISTS (
    SELECT 1 FROM pg_type t
    JOIN pg_enum e ON e.enumtypid = t.oid
    WHERE t.typname = 'TipoCategoria' AND e.enumlabel = 'MANO_DE_OBRA'
  ) THEN
    ALTER TYPE "TipoCategoria" RENAME VALUE 'EMPLEADO' TO 'MANO_DE_OBRA';
  END IF;
END $$;
