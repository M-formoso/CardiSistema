# Exploración: Cheques + reparto por obra en egresos (Bloque B)

**Fecha**: 2026-12-02 (revisión de la revisión del 2026-11-18, que a su vez revisaba la original del 2026-11-16)
**Módulos**: `cheques`, `movimientos`, `cajas`, `imputaciones`, `empresas` (back) · `BilleteraPage`, `NuevoEgresoDialog`, `NuevoChequeDialog`, `NuevoIngresoDialog`, `OrigenPicker`, `CarteraChequesDialog` (front)
**Origen**: reunión con Dani 2026-11-16 (`docs/reuniones/cardi-reunion-2026-11-16.md`, secciones 3.3 y 3.4). Decisiones adicionales 2026-11-18 y 2026-12-02 integradas abajo.
**Branch**: `main` (al día con producción). Hay un diff de trabajo sin commitear del 2026-12-02 (unificación Empresa en Mov/Cheque, ver §2.5).

> ⚠️ **Estado al 2026-12-02: el Bloque B está implementado end-to-end** en lo pedido en la reunión del 16/11. Las cuatro mejoras (G1..G4) están resueltas, con script de backfill idempotente. Resta un solo item abierto del Bloque (#25: botón "Pagar / Derivar" desde el cheque recién creado) y una capa fina de UX (badge del cheque en la fila de la Billetera). Esta revisión también documenta la unificación de Empresa como origen del cheque / ingreso (reunión Dani 2/12), que atraviesa este flujo.

---

## 1. Contexto y pedidos originales (reunión 16/11)

Dani detectó en la demo cuatro cosas rotas o faltantes (sección 3.3 de la minuta del 16/11). Estado actual de cada una:

| # | Pedido | Estado al 2026-12-02 |
|---|---|---|
| G1 | Al cargar un cheque, que **sume al saldo de Caja Cheques** | ✅ Resuelto (commit `8fbf4f1`): al crear un cheque TERCERO, en la misma transacción se crea un `Movimiento` tipo INGRESO contra la caja `CHEQUES_TERCEROS` que matchee la moneda. |
| G2 | El movimiento generado debe mostrar **detalle del cheque** (nro, banco, titular) | ✅ Resuelto (commit `8fbf4f1`): `ChequesService.descripcionCheque()` genera `"Cheque N° {numero} · {banco} · {librador o titular}"` y se guarda como `descripcion` del INGRESO. El listado de movimientos ya incluye `cheque: true`. |
| G3 | Al pagar un egreso con caja = **Caja Cheques**, listar los cheques en cartera y elegir uno | ✅ Resuelto (commit `35800de`): `NuevoEgresoDialog` detecta `cajaSel.tipo === 'CHEQUES_TERCEROS'` y muestra un combobox con los cheques `EN_CARTERA` filtrados por moneda. Al elegir uno, autocompleta monto y beneficiario. |
| G4 | Al pagar, **repartir en N líneas obra+monto** con **disponible restante en vivo** | ✅ Resuelto (commit `35800de`): el bloque "Imputación a obra(s)" ya era N:1; cuando hay cheque, el monto queda `readOnly` (= monto cheque) y se muestra `"Disponible del cheque: $X"` recalculado por cada cambio de línea. |

**Caso real de la reunión**: cheque Prolectric 2.000.000 → 1.709.xxx a Río Alto + ~291.000 a Galileo. Hoy es soportado end-to-end por el Enfoque A (ver §5).

---

## 2. Estado actual (al 2026-12-02)

### 2.1 Modelo (`backend/prisma/schema.prisma`)

Cambios desde la revisión del 18/11:

- **`Empresa`** (línea 578): tabla única para razones sociales (Cardi SAS, Picardi, y futuras). Reemplaza progresivamente a `Beneficiario(EMPRESA_PAGADORA)`. El enum `TipoBeneficiario.EMPRESA_PAGADORA` sigue existiendo pero está deprecado.
- **`Movimiento.empresaId`** (schema línea 876): FK opcional a `Empresa`. En INGRESO representa "quién nos pagó". No reemplaza a `beneficiarioId` (puede convivir), pero el `OrigenPicker` del `NuevoIngresoDialog` ahora alimenta `empresaId`, no `beneficiarioId`. (Diff de trabajo en `main`, migración pendiente — ver §2.5).
- **`Cheque.empresaId`** (schema línea 973): FK opcional a `Empresa`. "Empresa que entrega el cheque". El `NuevoChequeDialog` también alimenta este campo con el `OrigenPicker`.

Resto del modelo sin cambios respecto a la revisión del 18/11:

- **`Caja`**: `tipo` (`EFECTIVO`/`BANCO`/`CHEQUES_TERCEROS`/`OTRO`), `moneda`. El seed crea una sola caja `"Cheques de terceros"` tipo `CHEQUES_TERCEROS` en ARS. Para USD no hay caja seed (ver trampa T3).
- **`Movimiento`**: `chequeId: String?` + relación `cheque: Cheque?`. `grupoId` agrupa patas; `imputaciones: Imputacion[]`. Índices útiles: `[cajaId, fecha]`, `[origen, origenId]`.
- **`Imputacion`**: `movimientoId + obraId + monto + porcentaje`, unique `[movimientoId, obraId]`. La suma = `Movimiento.monto` se valida con `repartirMonto` de `@cardi/shared` + check en el service.
- **`Cheque`**: `tipo` (PROPIO/TERCERO), estados `EN_CARTERA/ENTREGADO/DEPOSITADO/COBRADO/EMITIDO/DEBITADO/RECHAZADO/ANULADO`. Relación inversa `movimientos: Movimiento[]` (un cheque puede estar vinculado a su INGRESO al cargarlo y a su EGRESO al pagarlo). Unique `[tipo, numero, banco]`.
- **`EstadoCheque`**: máquina de estados en `common/state-machines.ts`; transiciones validadas con `assertTransition('Cheque', actual, siguiente)`.

### 2.2 Backend — `ChequesService`

Archivo: `backend/src/modules/cheques/cheques.service.ts` (380 LOC).

**`create`** (línea 78):

Dentro de `prisma.$transaction`:
1. Si `tipo === TERCERO`, resuelve la caja destino (`cajaIngresoId` del DTO o única caja `CHEQUES_TERCEROS` activa en la moneda — error claro si hay 0 o >1).
2. Si viene `obraIngresoId`, valida que exista y esté activa.
3. Crea la fila `Cheque` con `estado = EN_CARTERA` (TERCERO) o `EMITIDO` (PROPIO), guardando `empresaId` (origen, 2/12).
4. **Para TERCERO**: crea el `Movimiento` INGRESO en la caja destino con descripción autogenerada, `chequeId`, `empresaId`, `obraIngresoId` opcional, cotización congelada. Setea `origen = MANUAL` + `origenId = cheque.id`.
5. Para PROPIO: no genera movimiento (diferido — ver trampa T2).

**`cambiarEstado`** (línea 287):

- Valida transición con state machine + reglas por tipo:
  - PROPIO → DEPOSITADO/COBRADO prohibido.
  - TERCERO → EMITIDO/DEBITADO prohibido.
- **Caso `EN_CARTERA → ANULADO` en TERCERO** (línea 311): dentro de una tx busca los INGRESOS CONFIRMADOS asociados al cheque y les crea la reversa (patrón anulación por reversa, idéntico a `MovimientosService.anular`). Los otros casos (anular desde ENTREGADO/DEPOSITADO/etc.) no revierten movimientos — gap conocido T7.

**`update`** (línea 269): solo campos cosméticos (banco, librador, titular, CUIT, observaciones, beneficiarioId). Monto/moneda/fechas no son editables desde este método.

### 2.3 Backend — `MovimientosService.crearEgreso`

Archivo: `backend/src/modules/movimientos/movimientos.service.ts` (1041 LOC total; egreso en línea 130-327).

Partes relevantes al flujo cheque:

- Líneas 178-201: si viene `dto.chequeId` valida fuera de la tx que el cheque **existe**, está **EN_CARTERA**, moneda **coincide** con la caja, y monto del egreso es **exactamente igual** al del cheque (Enfoque A: 1 cheque = 1 egreso, el reparto es por obra, no por valor).
- Líneas 277-289: dentro de la tx, re-lee el cheque y falla con `"El cheque ya no está disponible"` si cambió — evita race condition de dos egresos concurrentes eligiendo el mismo cheque. Pasa el cheque a `ENTREGADO` y linkea el `beneficiarioId` del egreso al cheque si estaba vacío.
- El resto del método mantiene todo lo previo:
  - Categoría auto `PAGO_PROV` para beneficiarios PROVEEDOR sin categoría explícita (línea 213-227).
  - Alta de `PrestamoEmpleado` en la misma tx si la categoría es `PREST_EMP` y el beneficiario es EMPLEADO (línea 293-313).
  - Reparto por obras (`repartirMonto` de `@cardi/shared`) o por vehículos (líneas 142-176).
  - Validación de obras activas (línea 148 + helper `validarObrasActivas` en 1028).

**`anular`** (línea 557) y **`editar`** (línea 652): la edición explícitamente prohíbe tocar `chequeId`, monto, caja, moneda, cotización, tipo — "si hay que corregir eso, se anula y se rehace" (comentario línea 643). La anulación NO revierte el estado del cheque a EN_CARTERA (gap T7).

### 2.4 Backend — Script de retroactivación

`backend/prisma/scripts/backfill-cheques-ingresos.ts` (commit `c56f792`): one-shot idempotente que recorre cheques TERCERO sin `movimientos` y les genera el INGRESO retroactivo. Correr una vez por entorno donde hubiera cheques pre-fix. En prod nunca fue necesario porque cada reset de demo arrastraba los datos.

### 2.5 Diff de trabajo sin commitear (2026-12-02) — unificación Empresa

`git status` muestra modificaciones pendientes:

```
M backend/prisma/schema.prisma
M backend/src/modules/cheques/cheques.service.ts
M backend/src/modules/cheques/dto/cheques.dto.ts
M backend/src/modules/movimientos/dto/movimientos.dto.ts
M backend/src/modules/movimientos/movimientos.service.ts
M frontend/src/components/OrigenPicker.tsx
M frontend/src/pages/billetera/NuevoChequeDialog.tsx
M frontend/src/pages/movimientos/NuevoIngresoDialog.tsx
?? backend/prisma/migrations/20261202210000_mov_cheque_empresa_id/
```

**Qué contiene el diff** (resumen del contexto de la reunión Dani 2/12 — ver tareas #47 "completed" y #15 "completed" en el tablero):

- **Schema**: agrega `empresaId: String?` + relación `empresa: Empresa?` en `Movimiento` y en `Cheque`, con índices.
- **Migración `20261202210000_mov_cheque_empresa_id/migration.sql`**: idempotente (`IF NOT EXISTS`, `DO $$ BEGIN ... EXCEPTION WHEN duplicate_object`). Agrega columnas + FK a `Empresa("id")` con `ON DELETE SET NULL`. Alineado con `.claude/MIGRATIONS_RULES.md`.
- **DTOs** (`cheques.dto.ts:20`, `movimientos.dto.ts:56`): aceptan `empresaId?: uuid`.
- **Services** (`cheques.service.ts:114`, `movimientos.service.ts:381`): persisten `empresaId` al crear cheque TERCERO + INGRESO asociado, y al crear INGRESO manual.
- **Frontend**:
  - `OrigenPicker.tsx` ahora selecciona `Empresa` (no `Beneficiario(EMPRESA_PAGADORA)`). Es el único "selector de origen" del sistema.
  - `NuevoChequeDialog.tsx` usa `OrigenPicker` para `empresaId`, label `"Origen (quién nos entrega el cheque)"`.
  - `NuevoIngresoDialog.tsx` usa `OrigenPicker` para `empresaId`.

**Impacto en el Bloque B**: ninguno funcional — el INGRESO generado al cargar cheque sigue cayendo en la caja correcta, cambia solo que ahora guarda `empresaId` (origen limpio) además del `beneficiarioId` opcional. Mejora la consulta "¿qué cheques recibimos de Fonte?" sin usar la lista contaminada de empleados.

**Riesgo**: la migración no corrió en prod todavía. Hasta que se commitee + Railway `prisma migrate deploy`, `empresaId` no existe en la base y los services nuevos van a fallar. Mateo tiene que commitear el bundle completo (schema + migration + código) junto.

### 2.6 Frontend — `NuevoChequeDialog`

Archivo: `frontend/src/pages/billetera/NuevoChequeDialog.tsx` (367 líneas).

Campos: tipo, número, banco (autocompletado inline con lista `BANCOS_AR`), titular/librador, CUIT, monto (`MoneyInput`), moneda, `fechaEmision`, `fechaPago`, `OrigenPicker` para `empresaId`.

Si `tipo === TERCERO`, bloque "Ingreso a la caja":
- Si hay 0 cajas CHEQUES_TERCEROS en la moneda → mensaje de error antes del submit.
- Si hay 1 → texto informativo con el nombre de la caja destino.
- Si hay más de 1 → `Combobox` para elegir caja destino.
- Combobox opcional para obra ingreso.

El submit llama a `chequesService.create` con `empresaId` + `cajaIngresoId` + `obraIngresoId` — el backend hace el resto en una sola transacción.

**Abierto — tarea #25**: botón "Pagar / Derivar" que al guardar dispare un callback que abra `NuevoEgresoDialog` con `cajaInicialId` + `chequeInicialId` + `tipoEgreso='PROVEEDOR'`. Props ya aceptadas por `NuevoEgresoDialog` (líneas 56-71 de su archivo); falta el disparador en el dialog del cheque y la orquestación en `BilleteraPage`.

### 2.7 Frontend — `NuevoEgresoDialog`

Archivo: `frontend/src/pages/movimientos/NuevoEgresoDialog.tsx` (976 LOC).

Modo cheque: `modoCheque = cajaSel?.tipo === 'CHEQUES_TERCEROS'`. Cuando se cumple:

- Bloque "Cheque a entregar *" (líneas 459-489): combobox buscable de cheques EN_CARTERA filtrados por moneda, label `"N° XXX · Banco · $ monto"`, hint `"pago dd/MM · librador"`.
- Al elegir cheque, `onChequeChange` setea `monto = cheque.monto` y copia `beneficiarioId` si estaba vacío.
- Preview inline con librador, monto formateado y vencimiento.
- Monto queda `readOnly` (línea 498) con tooltip que explica que el reparto es por obra, no por valor.
- `onCajaChange` autoselecciona `medioPago = CHEQUE_TERCERO` cuando la caja es CHEQUES_TERCEROS (línea 311).
- Indicador "Disponible del cheque: $X" (líneas 782-794), color según signo: `danger` si negativo, `warning` si sobra, `success` si cierra exacto.
- `puedeEnviar` bloquea si `modoCheque && !chequeId` (línea 190).

### 2.8 Frontend — `BilleteraPage` y `CarteraChequesDialog`

**`BilleteraPage`**:
- Bloque "Saldos" lee de `cajasService.saldos` (suma `Movimiento` CONFIRMADOS por caja). Caja Cheques ahora refleja el valor real de los cheques en cartera gracias a G1.
- Filtros por caja/tipo/obra/categoría/beneficiario combinables (commit `cccc7ee`).
- **Gap cosmético pendiente**: no muestra el cheque como badge en la fila del movimiento (`MovimientoRow` muestra solo descripción). El dato viaja (`mov.cheque` está en el payload), falta renderizarlo. Baja prioridad.

**`CarteraChequesDialog`**: visor agrupado por vencimiento + cambio de estado manual. Patrón Cocoguana. Sin interacción con el flujo de pago.

---

## 3. Por qué cada punto estaba roto (histórico) y cómo quedó resuelto

### G1 — Cheque no sumaba a Caja Cheques

**Causa original**: decisión de diseño. `ChequesService.create` solo insertaba en tabla `Cheque` sin tocar el libro de movimientos.
**Resolución**: en la misma transacción se crea un INGRESO contra la caja CHEQUES_TERCEROS. Descripción autogenerada, cotización congelada, `chequeId` seteado, `origen = MANUAL` + `origenId = cheque.id` (para trazabilidad).
**Riesgo residual**: si alguna vez la caja CHEQUES_TERCEROS existe en 0 o >1 variantes para la moneda del cheque, el create falla con `BadRequestException`. El usuario tiene que crearla primero; `NuevoChequeDialog` ya muestra el mensaje antes del submit.

### G2 — Movimiento sin detalle del cheque

**Causa original**: no había movimiento (G1). Secundariamente la UI no renderizaba el cheque incluido.
**Resolución**: la descripción autogenerada ya trae `"Cheque N° XXX · Banco · Librador"`, visible en la tabla de la Billetera. **Pendiente cosmético**: badge explícito en la fila para que se vea el cheque aunque se edite la descripción.

### G3 — Cheques en cartera no aparecían al pagar

**Causa original**: `NuevoEgresoDialog` no filtraba ni mostraba cheques.
**Resolución**: combobox de cheques EN_CARTERA por moneda cuando la caja es CHEQUES_TERCEROS. Backend valida estado/moneda/monto y cambia a ENTREGADO dentro de la tx.

### G4 — Disponible en vivo del cheque

**Causa original**: no había vínculo UI.
**Resolución**: `disponibleCheque = cheque.monto − sum(lineas.monto)`, indicador live con color semántico.

---

## 4. Áreas afectadas — estado al 2026-12-02

| Archivo | Estado | Pendiente |
|---|---|---|
| `backend/prisma/schema.prisma` | 🟡 Diff sin commitear: agrega `Movimiento.empresaId` / `Cheque.empresaId` | Commitear + deploy |
| `backend/prisma/migrations/20261202210000_mov_cheque_empresa_id/` | 🟡 Sin commitear | Commitear junto con el schema |
| `backend/src/modules/cheques/cheques.service.ts` | ✅ `create` genera INGRESO; persiste `empresaId`; `cambiarEstado` revierte al anular desde CARTERA | — |
| `backend/src/modules/cheques/dto/cheques.dto.ts` | ✅ `cajaIngresoId?`, `obraIngresoId?`, `empresaId?` opcionales | — |
| `backend/src/modules/movimientos/movimientos.service.ts` | ✅ validaciones de cheque + cambio de estado en tx + persiste `empresaId` en INGRESO | — |
| `backend/src/modules/movimientos/dto/movimientos.dto.ts` | ✅ `chequeId: uuid().optional()` + `empresaId?` en INGRESO | — |
| `backend/prisma/scripts/backfill-cheques-ingresos.ts` | ✅ one-shot idempotente | Solo correr si aparecen entornos con cheques pre-fix |
| `packages/shared/` | ✅ `repartirMonto` centralizado | — |
| `frontend/src/components/OrigenPicker.tsx` | ✅ apunta a `Empresa` (no más `Beneficiario(EMPRESA_PAGADORA)`) | — |
| `frontend/src/pages/billetera/NuevoChequeDialog.tsx` | 🟡 crea bien el cheque con `empresaId` | **#25**: botón "Pagar / Derivar" |
| `frontend/src/pages/movimientos/NuevoIngresoDialog.tsx` | ✅ usa OrigenPicker + envía `empresaId` | — |
| `frontend/src/pages/movimientos/NuevoEgresoDialog.tsx` | ✅ selector + disponible + autocompletar + acepta `cajaInicialId`/`chequeInicialId` | — |
| `frontend/src/pages/billetera/BilleteraPage.tsx` | 🟡 lista y saldos OK | Orquestar #25 (state `derivandoCheque`, abrir egreso con props); badge cheque en fila |
| `backend/prisma/seed.ts` | 🟡 crea Caja Cheques solo en ARS | Decidir si se agrega variante USD o se deja bajo demanda |

---

## 5. Enfoques posibles (histórico — para no perder la discusión)

### Enfoque A — Unidireccional 1 cheque = 1 egreso (**el que se implementó**)

Al crear un cheque TERCERO → INGRESO en Caja Cheques. Al pagar → se elige UN cheque, se usa entero, y la **repartición es por obra** (no por valor del cheque).

- **Pros**: mínimo cambio de modelo (ya existía `chequeId` 1:1), UX simple, cubre el 100% del caso Prolectric.
- **Cons**: si alguna vez se paga con 2 cheques juntos, hay que hacer 2 egresos.
- **Esfuerzo**: 1-2 días. **Implementado en commits `8fbf4f1` + `35800de` + `6a05e6e`.**

### Enfoque B — N cheques por egreso (modelo puente)

Modelo `MovimientoCheque(movimientoId, chequeId)` muchos-a-muchos.

- **Pros**: soporta "pagué con 3 cheques distintos a 2 obras".
- **Cons**: migración en prod, reescritura de includes, UI más compleja.
- **Esfuerzo**: 3-4 días. **Descartado por ahora. A revisar si Dani lo pide con un caso concreto.**

### Enfoque C — Híbrido (recomendado y aplicado)

Empezar con A, migrar a B si pasa. Alineado con CLAUDE.md § "no diseñar para requerimientos hipotéticos".

---

## 6. Trampas y dependencias con otros módulos

### T1 — Reset de demo y datos reales

El `reset-para-demo.ts` corre en prod antes de cada demo (commit `3fcce51`). Limpia cheques, movimientos, cajas (mantiene estructura). Si se va a correr el backfill de cheques pre-fix, hacerlo **después** del próximo reset con datos reales, no antes. El backfill es idempotente pero vacío si no hay cheques.

### T2 — Cheques PROPIOS (emitidos por Cardi)

Hoy el `create` NO genera movimiento para PROPIO (línea 83 del service). Razón: un cheque propio no toca el banco al emitirse — recién al **debitarse** descuenta de la caja Banco. Esto está diferido conscientemente. Impacto: si Cardi empieza a emitir cheques propios, va a ver el egreso recién cuando cambie estado a DEBITADO, y hoy ese cambio tampoco genera movimiento (`cambiarEstado` solo revierte al ANULAR desde CARTERA).

**Decisión abierta #4 de CLAUDE.md**: propuesta por defecto = el egreso se registra el día del pago (manual, egreso normal), el cheque propio queda como compromiso visible en cartera hasta que se debite. Si se avanza en este tema, es otro SDD.

### T3 — Caja CHEQUES_TERCEROS en USD

El seed solo crea la caja en ARS. Si entra un cheque USD, el `create` falla con `"No hay ninguna caja CHEQUES_TERCEROS en USD. Creala primero en Billetera → Cuentas."` El UI se puede crear a mano desde `GestionCuentasDialog`. Dani no ha pedido operar con cheques USD hasta ahora. Decisión pendiente: agregar al seed la variante USD (simple) vs seguir requiriendo creación manual (más explícito).

### T4 — Transferencia a banco (DEPOSITADO → COBRADO)

Hoy `cambiarEstado` NO genera movimiento al pasar un cheque de EN_CARTERA a DEPOSITADO/COBRADO. Esto significa que si se cobra un cheque en banco, el saldo de Caja Cheques NO baja ni el de Caja Banco sube — hay que registrarlo como transferencia manual. **Fuera del alcance de la reunión del 16/11**; marcarlo como gap conocido para iteración futura. Si entra con un caso real, es otro SDD chico.

### T5 — Dependencia con `certificaciones` y `liquidaciones`

Verificado por `grep` — ninguno de los dos módulos referencia `chequeId` directamente. Ambos crean egresos vía `crearEgreso` y heredan todo el soporte cheque de forma gratuita.

- **Certificaciones**: cuando se registra un pago parcial y el usuario elige caja CHEQUES_TERCEROS, el flujo de `NuevoEgresoDialog` aplica igual. Falta probar end-to-end (no vimos este caso en vivo).
- **Liquidaciones semanales**: el pago se hace en lote desde `LiquidacionesService.pagar`. Si ese método cablea con caja CHEQUES_TERCEROS (poco probable para empleados — se paga en efectivo o transferencia) habría que decidir si se permite un cheque por empleado. **Por ahora no se permite** (UI del flujo de liquidación no ofrece el selector). No es un caso de uso real de Cardi.

### T6 — Pago a proveedor

`ProveedorDetallePage` tiene un botón "Registrar pago" que abre `NuevoEgresoDialog` con `beneficiarioInicialId` + `imputacionesSugeridas` (saldo por obra). Si el proveedor eligió caja CHEQUES_TERCEROS, aparece el bloque de cheque también. Es el camino más usado en la demo. **Punto de intersección con #25**: la derivación desde "Nuevo cheque → Pagar/Derivar" cae acá, con el cheque ya pre-seleccionado y `tipoEgreso` forzado a `PROVEEDOR`.

### T7 — Edición de movimientos con cheque

`MovimientosService.editar` prohíbe explícitamente modificar `chequeId`, monto, caja, moneda y cotización (comentario línea 643). Para corregir un pago con cheque mal cargado hay que **anular** y volver a cargar. La anulación del EGRESO hoy **NO revierte el estado del cheque** (que pasó a ENTREGADO): queda ENTREGADO aunque el pago se haya revertido. **Gap conocido** — si se detecta como problema real, el fix es devolver el cheque a EN_CARTERA en el bloque de reversas de `anular`. Mitigación actual: el usuario puede cambiar manualmente el estado del cheque desde la cartera.

### T8 — Concurrencia

Dos usuarios eligiendo el mismo cheque al mismo tiempo: resuelto parcialmente — el `crearEgreso` re-lee dentro de la tx y falla si cambió el estado (línea 277). No es un SELECT FOR UPDATE, pero el write-after-read fail es suficiente para el throughput esperado (una oficina chica).

### T9 — Deploy orden del diff 2/12

La migración `20261202210000_mov_cheque_empresa_id` agrega columnas con FK a `Empresa`. El modelo `Empresa` ya existe en prod (seed activo). El deploy debe ser atómico: schema + migration + services + frontend en un solo commit → push → Railway deploy. Si se sube solo código y la migración queda sin commitear, los services van a fallar en runtime porque Prisma generado no reconoce `empresaId`.

---

## 7. Preguntas abiertas

1. **Badge visual del cheque en la fila de movimiento**: ¿se agrega chip con N° de cheque al lado del tipo en `BilleteraPage`? Mejora la lectura. Costo: bajo.
2. **Caja Cheques USD en el seed**: ¿se precrea o se deja bajo demanda? Esperar a que aparezca el caso real.
3. **Anular EGRESO con cheque**: ¿devolver el cheque a EN_CARTERA automáticamente? Decidir con Dani si es mejor eso o dejar que lo mueva a mano (le da control pero cuesta un paso extra).
4. **Transferencia Caja Cheques → Banco al cobrar**: alcance futuro. No es de esta iteración.
5. **Cheques PROPIOS**: decisión abierta #4 de CLAUDE.md sigue abierta. Fuera del Bloque B.
6. **Permitir cheque en liquidación semanal**: no hay caso de uso hoy. Si aparece, un SDD aparte.

---

## 8. Próximo paso sugerido

El Bloque B está **95% implementado**. Resta:

1. **Commitear + deployar el diff 2/12** (tarea #47 ya marcada "completed" en el tablero, pero `git status` muestra que falta el commit). Esto incluye schema, migración y código del Empresa unificado. Alto impacto (bloquea otros flujos si falla la migración) pero bajo riesgo porque la migración es aditiva e idempotente.
2. **Cerrar #25** (in_progress): botón "Pagar / Derivar" en `NuevoChequeDialog` + orquestación en `BilleteraPage`. Esfuerzo: medio día. No requiere nuevo SDD — el diseño ya está: `NuevoEgresoDialog` acepta `cajaInicialId` + `chequeInicialId` + `tipoEgreso` (líneas 56-71).
3. **Gap cosmético**: badge del cheque en la fila del listado de movimientos (pregunta abierta 1). Esfuerzo: 1 hora. No es bloqueante.
4. **Pendientes diferidos** (T2/T3/T4/T7): cada uno un mini-SDD si aparece caso real. No agendarlos sin señal del cliente.

Sin cambios de modelo ni migraciones Prisma adicionales para completar el Bloque B más allá de lo del punto 1. El exploration del 16/11 proponía Enfoque C y así se implementó.
