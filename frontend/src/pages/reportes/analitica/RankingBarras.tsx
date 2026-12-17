import { useState } from 'react';
import { cn } from '@/lib/utils';
import { formatearMonto } from '@/lib/formatters';
import { OTROS, porcentaje, type Grupo, type Moneda } from './agregaciones';
import { Vacio } from './comunes';

/**
 * Ranking horizontal clickeable (obras, beneficiarios…). Cada barra lleva su
 * nombre y su monto escritos, y un clic la agrega/saca del filtro.
 */
export function RankingBarras({
  grupos,
  moneda,
  seleccion,
  onToggle,
  color,
  limite = 10,
  detalle,
}: {
  grupos: Grupo[];
  moneda: Moneda;
  seleccion: string[];
  onToggle: (clave: string) => void;
  /** Color de la barra por clave; si no, el primario. */
  color?: (clave: string) => string;
  limite?: number;
  /** Texto secundario por fila (ej. tipo de beneficiario). */
  detalle?: (g: Grupo) => string | undefined;
}) {
  const [expandido, setExpandido] = useState(false);
  if (grupos.length === 0) return <Vacio />;

  const total = grupos.reduce((a, g) => a + g.valor, 0);
  const max = Math.max(...grupos.map((g) => g.valor), 0);
  const visibles = expandido ? grupos : grupos.slice(0, limite);
  const haySeleccion = seleccion.length > 0;

  return (
    <div>
      <ul className="space-y-1">
        {visibles.map((g) => {
          const sel = seleccion.includes(g.clave);
          const atenuado = haySeleccion && !sel;
          const ancho = max > 0 ? Math.max((g.valor / max) * 100, 0.5) : 0;
          const extra = detalle?.(g);
          return (
            <li key={g.clave}>
              <button
                type="button"
                disabled={g.clave === OTROS}
                onClick={() => onToggle(g.clave)}
                aria-pressed={sel}
                title={`${g.nombre}: ${formatearMonto(g.valor, moneda)} · ${g.movimientos} mov.`}
                className={cn(
                  'group w-full text-left rounded-md px-2 py-1.5 transition-colors',
                  'hover:bg-background focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring',
                  sel && 'bg-primary/5 ring-1 ring-primary/30',
                )}
              >
                <div className="flex items-baseline justify-between gap-3 text-xs mb-1">
                  <span
                    className={cn(
                      'truncate font-medium',
                      atenuado ? 'text-muted' : 'text-foreground',
                    )}
                  >
                    {g.nombre}
                    {extra && <span className="ml-1.5 font-normal text-muted">{extra}</span>}
                  </span>
                  <span className="num shrink-0 text-muted">
                    <span className={cn('font-semibold', !atenuado && 'text-foreground')}>
                      {formatearMonto(g.valor, moneda)}
                    </span>
                    <span className="ml-2 inline-block w-10 text-right">
                      {porcentaje(g.valor, total)}
                    </span>
                  </span>
                </div>
                <div className="h-2 rounded-full bg-background overflow-hidden">
                  <div
                    className={cn(
                      'h-full rounded-full transition-all duration-300',
                      atenuado && 'opacity-30',
                    )}
                    style={{
                      width: `${ancho}%`,
                      background: color ? color(g.clave) : 'hsl(var(--primary))',
                    }}
                  />
                </div>
              </button>
            </li>
          );
        })}
      </ul>
      {grupos.length > limite && (
        <button
          type="button"
          onClick={() => setExpandido((v) => !v)}
          className="mt-2 text-xs font-medium text-primary hover:underline px-2"
        >
          {expandido ? 'Mostrar menos' : `Ver los ${grupos.length}`}
        </button>
      )}
    </div>
  );
}
