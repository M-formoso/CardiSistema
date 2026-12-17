import { useCallback, useRef, useState } from 'react';
import type { Movimiento } from '@/services/movimientosService';

/**
 * Selección múltiple de movimientos para sumar (reunión Dani 26/11).
 *
 * Guarda los movimientos completos (no solo el id), así los totales incluyen
 * lo seleccionado en otras páginas. Soporta Shift+clic para elegir un rango
 * dentro de la página visible.
 */
export function useSeleccion() {
  const [sel, setSel] = useState<Map<string, Movimiento>>(new Map());
  const ancla = useRef<string | null>(null);

  const toggle = useCallback(
    (m: Movimiento, opts: { rango?: boolean; visibles?: Movimiento[] } = {}) => {
      // El ancla se lee y se mueve fuera del updater: React puede correr el
      // updater dos veces (StrictMode) y tiene que ser puro.
      const { rango, visibles } = opts;
      const desde = ancla.current;
      ancla.current = m.id;
      if (rango && visibles && desde) {
        const a = visibles.findIndex((x) => x.id === desde);
        const b = visibles.findIndex((x) => x.id === m.id);
        if (a >= 0 && b >= 0) {
          const [i, j] = a < b ? [a, b] : [b, a];
          const tramo = visibles.slice(i, j + 1);
          setSel((prev) => {
            const next = new Map(prev);
            for (const x of tramo) next.set(x.id, x);
            return next;
          });
          return;
        }
      }
      setSel((prev) => {
        const next = new Map(prev);
        if (next.has(m.id)) next.delete(m.id);
        else next.set(m.id, m);
        return next;
      });
    },
    [],
  );

  const agregarVarios = useCallback((movs: Movimiento[]) => {
    setSel((prev) => {
      const next = new Map(prev);
      for (const m of movs) next.set(m.id, m);
      return next;
    });
  }, []);

  const quitarVarios = useCallback((movs: Movimiento[]) => {
    setSel((prev) => {
      const next = new Map(prev);
      for (const m of movs) next.delete(m.id);
      return next;
    });
  }, []);

  const limpiar = useCallback(() => {
    ancla.current = null;
    setSel(new Map());
  }, []);

  return {
    seleccionados: sel,
    activo: sel.size > 0,
    tiene: (id: string) => sel.has(id),
    toggle,
    agregarVarios,
    quitarVarios,
    limpiar,
  };
}

export type Seleccion = ReturnType<typeof useSeleccion>;
