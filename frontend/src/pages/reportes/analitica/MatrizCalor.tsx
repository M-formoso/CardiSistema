import { useState } from 'react';
import { cn } from '@/lib/utils';
import { formatearMonto } from '@/lib/formatters';
import { OTROS, formatearCompacto, porcentaje, type Matriz, type Moneda } from './agregaciones';
import { Vacio } from './comunes';

const PASOS = 7;

/**
 * Mapa de calor fila × columna (por defecto obra × categoría). Intensidad =
 * monto (rampa secuencial de un solo tono). Clic en una celda filtra las dos
 * dimensiones; clic en un encabezado filtra solo esa.
 */
export function MatrizCalor({
  datos,
  moneda,
  etiquetaFilas,
  onCelda,
  onFila,
  onColumna,
  seleccionFilas,
  seleccionColumnas,
}: {
  datos: Matriz;
  moneda: Moneda;
  etiquetaFilas: string;
  onCelda: (fila: string, col: string) => void;
  onFila: (fila: string) => void;
  onColumna: (col: string) => void;
  seleccionFilas: string[];
  seleccionColumnas: string[];
}) {
  const [hover, setHover] = useState<{ f: string; c: string } | null>(null);
  const { filas, columnas, celdas, max } = datos;
  if (filas.length === 0 || columnas.length === 0) return <Vacio />;

  const paso = (v: number) => (v <= 0 || max <= 0 ? 0 : Math.max(1, Math.ceil((v / max) * PASOS)));
  const totalGeneral = filas.reduce((a, f) => a + f.valor, 0);

  return (
    <div className="space-y-3">
      <div className="overflow-x-auto -mx-1 px-1">
        <table className="w-full border-separate border-spacing-[3px] text-xs min-w-[640px]">
          <thead>
            <tr>
              <th className="text-left font-medium text-muted px-2 py-1 w-[180px]">
                {etiquetaFilas}
              </th>
              {columnas.map((c) => (
                <th key={c.clave} className="font-medium px-1 py-1 align-bottom">
                  <button
                    type="button"
                    disabled={c.clave === OTROS}
                    onClick={() => onColumna(c.clave)}
                    title={c.nombre}
                    className={cn(
                      'w-full truncate rounded px-1 py-0.5 text-center hover:bg-background',
                      seleccionColumnas.includes(c.clave)
                        ? 'text-primary font-semibold'
                        : 'text-muted',
                      hover?.c === c.clave && 'text-foreground',
                    )}
                  >
                    {c.nombre}
                  </button>
                </th>
              ))}
              <th className="font-medium text-muted px-2 py-1 text-right">Total</th>
            </tr>
          </thead>
          <tbody>
            {filas.map((f) => (
              <tr key={f.clave}>
                <th scope="row" className="text-left font-medium p-0">
                  <button
                    type="button"
                    disabled={f.clave === OTROS}
                    onClick={() => onFila(f.clave)}
                    title={f.nombre}
                    className={cn(
                      'w-full max-w-[180px] truncate rounded px-2 py-1.5 text-left hover:bg-background',
                      seleccionFilas.includes(f.clave) ? 'text-primary font-semibold' : '',
                      hover?.f === f.clave && 'bg-background',
                    )}
                  >
                    {f.nombre}
                  </button>
                </th>
                {columnas.map((c) => {
                  const v = celdas.get(`${f.clave}|${c.clave}`) ?? 0;
                  const p = paso(v);
                  const deshabilitada = v <= 0 || f.clave === OTROS || c.clave === OTROS;
                  return (
                    <td key={c.clave} className="p-0">
                      <button
                        type="button"
                        disabled={deshabilitada}
                        onClick={() => onCelda(f.clave, c.clave)}
                        onMouseEnter={() => setHover({ f: f.clave, c: c.clave })}
                        onMouseLeave={() => setHover(null)}
                        title={`${f.nombre} · ${c.nombre}\n${formatearMonto(v, moneda)} (${porcentaje(v, f.valor)} de la fila)`}
                        className={cn(
                          'w-full h-9 rounded-md num text-[11px] font-medium transition-transform',
                          'focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring',
                          !deshabilitada && 'hover:scale-[1.06] hover:shadow-md cursor-pointer',
                          p >= 5
                            ? 'text-white dark:text-background'
                            : p === 4
                              ? 'text-white'
                              : 'text-foreground',
                          hover && hover.f !== f.clave && hover.c !== c.clave && 'opacity-70',
                        )}
                        style={{ background: `var(--viz-seq-${p})` }}
                      >
                        {v > 0 ? formatearCompacto(v, moneda).replace(/^(US)?\$ /, '') : '—'}
                      </button>
                    </td>
                  );
                })}
                <td className="px-2 text-right num font-semibold whitespace-nowrap">
                  {formatearCompacto(f.valor, moneda)}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <div className="flex items-center gap-2 text-[11px] text-muted flex-wrap">
        <span>Menos</span>
        <div className="flex gap-[2px]">
          {Array.from({ length: PASOS }, (_, i) => (
            <span
              key={i}
              className="h-2.5 w-6 rounded-sm"
              style={{ background: `var(--viz-seq-${i + 1})` }}
            />
          ))}
        </div>
        <span>Más</span>
        <span className="ml-auto">
          Total {formatearMonto(totalGeneral, moneda)} · clic en una celda para filtrar
        </span>
      </div>
    </div>
  );
}
