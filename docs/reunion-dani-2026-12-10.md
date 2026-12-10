# Reunión con Dani (Cardi) — 10/12/2026

Revisión del sistema en vivo: carga de gastos, certificaciones, billetera y cómo migrar la planilla de Excel de 2026.

---

## Lo más importante

1. **Dani dejó de usar el sistema** porque encontró errores en los números (horas extra mal calculadas, subtotales que no cierran). Hasta que confíe en los cálculos, va a seguir con el Excel en paralelo. Los arreglos de cálculo van primero.
2. **Necesita 2026 cargado** para liquidar certificaciones y responder a sus hermanos (se viene fin de año y todos piden plata). Sin la migración, el sistema no le saca la doble carga.
3. **La clave de la migración es normalizar**: cada gasto con un TIPO y una CATEGORÍA. Dani va a marcar su planilla y Mateo importa en base a eso.
4. Mateo se comprometió a tener los cambios de código **para mañana (11/12)** y a mandarle la plantilla de clasificación **en un par de días**.

---

## Qué tengo que desarrollar o modificar (ordenado por prioridad)

### A. Cálculos de plata (urgente: es lo que le hizo perder confianza)

**1. Hora extra = jornal / 8**
- Hoy: jornal 50.000 da 9.375 la hora extra; tiene que dar 6.250.
- Causa encontrada: `backend/src/modules/empleados/empleados-seed.ts:97` calcula `(jornal / 8) * 1.5`. Sale exactamente 9.375. Además `valorHoraExtra` se guarda como un campo fijo en el legajo, en la categoría y en el historial, en vez de calcularse.
- A hacer:
  - Calcular siempre `jornal / 8`, sin 1,5.
  - Recalcularlo solo cada vez que cambia el jornal: en el empleado, la categoría y la actualización masiva de `categorias-empleados.service.ts:124`.
  - Script para corregir los legajos, las categorías y el historial que ya existen.
  - Revisar las liquidaciones ya creadas con el valor viejo (por ej. González Luciano en la de Sul). Confirmar con Dani si se recalculan o se rehacen.

**2. El subtotal por empleado no suma viáticos ni otros conceptos**
- Causa: `frontend/src/pages/CertificacionesPage.tsx:789` hace `sub = días × jornal + hs × valorHE + porTanto`. No suma viáticos, bonos, boletos ni préstamos. El total general (línea 371) sí los suma, y por eso el recibo impreso sale bien pero la vista previa no.
- A hacer: armar una sola función `calcularSubtotalEmpleado()` y usarla en las dos partes, para que el subtotal y el total no vuelvan a diferir.

**3. No dejar crear ni imprimir una certificación con días cargados y jornal en $0**
- Caso real: Gallardo Pablo, 5 días con jornal en 0. Se dio cuenta recién al separar la plata.
- A hacer: validar en el front y en el back (`liquidaciones.service.ts` upsertItem). Si el empleado tiene días y el jornal es 0, mostrar un error que lo diga.

**4. Editar una certificación aunque ya esté pagada y que se recalcule todo**
- Hoy solo se editan ítems en estado BORRADOR (`liquidaciones.service.ts:351`). La máquina de estados no prevé editar después de pagar (`common/state-machines.ts:44-47`).
- Lo que se acordó:
  - Se puede editar pagada o impaga, y se recalculan los totales.
  - Si el monto **sube** después de pagar: pasa a PAGADA_PARCIAL, muestra lo pagado y lo que falta.
  - Si el monto **baja**: queda saldo a favor que se descuenta en la próxima certificación de ese empleado o contratista.
  - Reimprimir el recibo con los números nuevos. El recibo sigue saliendo solo después de pagar, que es como lo usa Dani.
- Hay que modelar el saldo a favor. Puede ir como un concepto que se aplica en la próxima liquidación, igual que los adelantos (`adelantosPendientesDe`).

### B. Anular, eliminar y papelera

**5. Eliminar directo si es propietario, solicitar anulación si no lo es**
- Hoy `movimientos.service.ts:624` anula por REVERSA. Tacha el original y crea un movimiento inverso, que en la billetera se ve como un "ingreso". A Dani lo marea ("no es un ingreso en ningún momento").
- Lo que se acordó:
  - **ADMIN (propietario)**: elimina. El movimiento desaparece de la billetera, el saldo de la caja se recompone solo y el movimiento va a la papelera. No se ve ni el egreso ni la reversa.
  - **CARGA u otros roles**: botón "Solicitar anulación". El movimiento queda con una etiqueta "Anulación solicitada por X". El ADMIN aprueba y sigue el mismo camino de arriba.
- Recomendación: hacerlo con *soft delete* (`deletedAt`, `deletedById`, motivo) y dejar el registro en auditoría. Para Dani "se borra", pero queda el rastro. Si otra persona maneja plata, vas a querer saber qué se eliminó.
- Afecta los permisos: agregar `movimientos:solicitar_anulacion` al rol CARGA en `auth/permisos/roles.ts` y dejar `movimientos:eliminar` solo para ADMIN.

**6. Papelera**
- Sección nueva con lo eliminado (movimientos y certificaciones) y la opción de **restaurar**.
- Que desde la papelera se pueda **editar y volver a cargar**. Caso de uso: la certificación que salió con $0 se recupera, se corrige y se vuelve a activar, sin cargarla de cero.
- Definir cuánto tiempo queda algo en la papelera antes de borrarse del todo (proponer 30 días).
- Las certificaciones hoy no tienen eliminar ni anular. Hay que sumarlo con el mismo esquema, revirtiendo el pago en la billetera.

### C. Certificaciones: usabilidad

**7. Orden: la última creada arriba**
- Hoy `liquidaciones.service.ts:95` ordena por `semanaInicio desc`. Dani ve primero las más viejas (las de prueba y las de la misma semana quedan desordenadas).
- A hacer: ordenar por `createdAt desc`, o por `semanaInicio desc` y después `createdAt desc`. Él pidió literalmente "la que creé última, primero".

**8. Filtrar certificaciones por empleado o contratista**
- Hoy solo se filtra por obra y estado (`FiltrosLiquidacionDto`). Agregar un filtro por beneficiario o empleado, buscando por los ítems de la liquidación (ej. "todas las de Leo").

**9. Viático: obra por defecto (sin cambios)**
- Le explicaste que por defecto va a la obra principal de la certificación y se puede cambiar. Le pareció bien así. Nada que tocar.

### D. Categorías y carga de egresos

**10. Código de categoría automático**
- Dani no quiere ver ni cargar el código. El error al crear "flete" venía de un código duplicado. Ya está el fix del mensaje (`e3deb6d`), pero el pedido es otro.
- A hacer: sacar el campo del formulario y generar el código solo desde el nombre (slug en mayúsculas con sufijo si se repite). Hoy es obligatorio: `categorias/dto/categorias.dto.ts:7`.

**11. Tipos de gasto y categorías anidadas (estilo Fonte)**
- Al cargar un egreso: elegir primero el **TIPO**, después la **CATEGORÍA** filtrada por ese tipo, después la obra y el beneficiario.
- Tipos acordados:

| Tipo | Qué entra | Ejemplos de la reunión |
|---|---|---|
| Mano de obra | Contratistas y oficios externos | Johnny Maldonado → categoría "Electricista"; Jonás Mont Petit → "Jonás contratista plomería" |
| Certificación | Empleados propios, sale de la sección Certificaciones | Jornales, albañilería y herrería de gente propia |
| Servicio | Servicios y gastos fijos | EPEC, Agua Muni, seguro, municipalidad, fletes ("Lechu" → Flete), higiene y seguridad (Dania, Christian López) |
| Proveedor | Materiales y alquiler de equipos | Casa Santo → Ferretería; Alquilo Todo (andamios de Mont Petit) |
| General | Gasto de empresa repartido entre obras | Gastos empresa, incidencias, varios |

- Hoy el enum `TipoCategoria` (`schema.prisma:62`) tiene INGRESO, SERVICIO, PROVEEDOR, EMPLEADO y GENERAL. Hay que cambiar EMPLEADO por MANO_DE_OBRA y ver cómo se representa "Certificación". Puede ser un tipo derivado de las liquidaciones, que no se elige a mano en un egreso suelto.
- Proveedores: separar **proveedor de materiales** de **proveedor de servicio** en el beneficiario. Dani lo pidió explícitamente.
- Queda una duda abierta: "Daniel sueldo" lo propusiste como Servicio con categoría Sueldos. Que Dani lo confirme en la planilla.

### E. Billetera: vista

**12. Grilla más compacta**
- Sacar la columna **Tipo**: el ingreso va en verde y el egreso en rojo, directo en el monto.
- Signo **$ y monto siempre en la misma línea**, sin superposición ni salto, aunque el número sea largo (ej. 925.000 o 2.117.000). Aplica al modo noche y al modo día.
- Sacar el **equivalente en USD** de la grilla y dejarlo solo en el detalle del movimiento. Lo usa al certificar, pero en la vista general ocupa lugar.
- Objetivo: más chico y ordenado para control visual.

### F. Migración de datos 2026

**13. Plantilla de clasificación para Dani (non-code, pero bloquea todo lo demás)**
- Prometiste mandarla en un par de días.
- Sobre la solapa de gastos del Excel: columnas **Tipo** (marcar con una cruz), **Categoría** (texto) y **Obra**. Con que Dani marque cada nombre una vez (ej. "Lechu" = Servicio/Flete), ese criterio se aplica a todas sus filas.
- Arrancar por la obra con más movimiento.

**14. Extender el importador a todo 2026**
- Ya existe `backend/prisma/scripts/importar-gastos-planilla.ts`. Cubre solo octubre y noviembre e infiere la obra por "headers" con un diccionario fijo.
- A hacer:
  - Leer las columnas nuevas Tipo, Categoría y Obra de la planilla de Dani.
  - Ampliar el rango a enero–diciembre 2026.
  - Diccionario de normalización (Lechu → Flete, Dania y López → Higiene y seguridad, etc.).
  - Overrides por fila (ej. andamios Mont Petit → Proveedor Alquilo Todo en obra Mont Petit).
- Certificaciones históricas: Dani tiene el desglose en el Excel "Costo por obra". Evaluar importarlas como liquidaciones, no como gastos generales. Él rechazó cargarlas como gasto general prorrateado porque las arma por obra.

**15. Reset a cero antes de la carga real**
- Dani quiere arrancar limpio después de estos cambios. Hay un script nuevo sin commitear, `backend/prisma/scripts/limpiar-mov-y-cert.ts`, que puede servir. Revisarlo y commitearlo.
- No va a poder dedicarle tiempo hasta la semana que viene. Calendarizar la carga juntos (viernes o lunes).

---

## Auditoría contra el código (estado al 10/12)

| # | Pedido | Estado en el código | Evidencia |
|---|---|---|---|
| 1 | Hora extra = jornal/8 | Bug confirmado: usa ×1,5 y lo guarda fijo | `empleados-seed.ts:97`, `schema.prisma:501/531/555/577` |
| 2 | Subtotal con viáticos | Bug confirmado | `CertificacionesPage.tsx:789` vs `:371` |
| 3 | Bloquear jornal $0 | No existe la validación | `liquidaciones.service.ts` upsertItem |
| 4 | Editar certificación pagada | No soportado: solo BORRADOR | `liquidaciones.service.ts:351`, `state-machines.ts:44` |
| 5 | Eliminar / solicitar anulación | Hoy anula por reversa visible | `movimientos.service.ts:624-705` |
| 6 | Papelera | No existe | — |
| 7 | Orden certificaciones | Ordena por semanaInicio | `liquidaciones.service.ts:95` |
| 8 | Filtro por empleado | No existe | `liquidaciones.dto.ts` |
| 10 | Código automático | Obligatorio y manual (mensaje de error ya arreglado) | `categorias.dto.ts:7`, commit `e3deb6d` |
| 11 | Tipos de gasto | Enum incompleto (no hay Mano de obra ni Certificación) | `schema.prisma:62` |
| 12 | Grilla billetera | Columna Tipo y USD presentes | `BilleteraPage.tsx:373` |
| 14 | Importador 2026 | Existe solo para octubre y noviembre | `importar-gastos-planilla.ts` |
| — | Certificación pagada en billetera | Funciona (lo comprobaron en vivo). Lo que Dani no veía eran pagos anulados que aparecían como "ingreso" de reversa | — |

### Lo que encontré además (no lo pidió, pero conviene)
- **Riesgo de que vuelvan a fallar los números**: `valorHoraExtra` desnormalizado en cuatro lugares. Aunque arregles la fórmula, cualquier dato viejo o carga manual vuelve a romperlo. Recomendado: no guardarlo y calcularlo siempre desde el jornal vigente. Si algún día un empleado necesita un valor distinto, que sea un override explícito.
- **Cálculo de subtotales en el front**: lo hace el front y el back recalcula aparte. Conviene que el back sea la única fuente y el front muestre la vista previa con la misma función compartida (`packages/`), así la pantalla y el recibo no vuelven a diferir.
- **Script sin commitear**: `limpiar-mov-y-cert.ts`. Commitearlo o borrarlo antes del reset.
- **Pruebas**: escribir pruebas unitarias del cálculo de liquidación (jornal, horas extra, viáticos, préstamos, saldo a favor) antes de tocar la edición de pagadas. Es la parte donde un error le cuesta plata al cliente.

---

## Compromisos
- **Mateo**: puntos 1 a 12 implementados para mañana (11/12). Plantilla de clasificación en un par de días.
- **Dani**: marcar Tipo y Categoría en la planilla de gastos, arrancando por la obra con más movimiento. Va a tener tiempo la semana que viene.
- **Juntos**: carga y reset del sistema, a coordinar (viernes o lunes).
