-- Reportado por Marcelo 2026-12-10: una cert pagada quedaba en "Cerrada" y
-- otra en "Pagada" sin un motivo claro para él. El estado CERRADA no agrega
-- valor funcional (bloqueaba edición y no se diferencia visualmente de
-- PAGADA). Se promueven todas las CERRADAS a PAGADA y la app ya no permite
-- transicionar a CERRADA.
--
-- El valor CERRADA queda en el enum (Postgres no permite dropear valores de
-- enum sin recrearlo). Nada lo setea y la UI lo muestra como PAGADA por si
-- queda alguno desde una migración manual externa.

UPDATE "LiquidacionSemanal" SET estado = 'PAGADA' WHERE estado = 'CERRADA';
