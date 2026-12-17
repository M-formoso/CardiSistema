import { useState } from 'react';
import { Cell, Pie, PieChart, ResponsiveContainer, Sector } from 'recharts';
import { cn } from '@/lib/utils';
import { formatearMonto } from '@/lib/formatters';
import {
  COLOR_OTROS,
  OTROS,
  formatearCompacto,
  porcentaje,
  topConOtros,
  type Grupo,
  type Moneda,
} from './agregaciones';
import { Vacio } from './comunes';

type SectorProps = {
  cx: number;
  cy: number;
  innerRadius: number;
  outerRadius: number;
  startAngle: number;
  endAngle: number;
  fill: string;
};

/**
 * Dona con total al centro + lista lateral clickeable. Al pasar el mouse por
 * un sector o por la lista, el centro muestra ese ítem.
 */
export function GraficoDona({
  grupos,
  moneda,
  seleccion,
  onToggle,
  color,
  maxSectores = 7,
}: {
  grupos: Grupo[];
  moneda: Moneda;
  seleccion: string[];
  onToggle: (clave: string) => void;
  color: (clave: string) => string;
  maxSectores?: number;
}) {
  const [hover, setHover] = useState<string | null>(null);
  if (grupos.length === 0) return <Vacio />;

  const datos = topConOtros(
    grupos.filter((g) => g.valor > 0),
    maxSectores,
  );
  const total = datos.reduce((a, g) => a + g.valor, 0);
  const activo = datos.find((d) => d.clave === hover);
  const haySeleccion = seleccion.length > 0;
  const colorDe = (k: string) => (k === OTROS ? COLOR_OTROS : color(k));
  const idxActivo = activo ? datos.indexOf(activo) : -1;

  return (
    <div className="grid gap-4 sm:grid-cols-[minmax(0,180px)_1fr] items-center">
      <div className="relative h-[200px]">
        <ResponsiveContainer width="100%" height="100%">
          <PieChart>
            <Pie
              data={datos}
              dataKey="valor"
              nameKey="nombre"
              innerRadius="64%"
              outerRadius="92%"
              paddingAngle={1.5}
              stroke="hsl(var(--card))"
              strokeWidth={2}
              isAnimationActive
              animationDuration={500}
              activeIndex={idxActivo >= 0 ? idxActivo : undefined}
              activeShape={(p: unknown) => {
                const s = p as SectorProps;
                return <Sector {...s} outerRadius={s.outerRadius + 5} />;
              }}
              onMouseEnter={(_: unknown, i: number) => setHover(datos[i]?.clave ?? null)}
              onMouseLeave={() => setHover(null)}
              onClick={(_: unknown, i: number) => {
                const k = datos[i]?.clave;
                if (k && k !== OTROS) onToggle(k);
              }}
              className="cursor-pointer outline-none"
            >
              {datos.map((d) => (
                <Cell
                  key={d.clave}
                  fill={colorDe(d.clave)}
                  opacity={haySeleccion && !seleccion.includes(d.clave) ? 0.3 : 1}
                />
              ))}
            </Pie>
          </PieChart>
        </ResponsiveContainer>
        <div className="pointer-events-none absolute inset-0 flex flex-col items-center justify-center text-center px-10">
          <span className="text-[11px] text-muted truncate max-w-full">
            {activo ? activo.nombre : 'Total'}
          </span>
          <span className="text-lg font-bold num leading-tight">
            {formatearCompacto(activo ? activo.valor : total, moneda)}
          </span>
          {activo && (
            <span className="text-[11px] text-muted num">{porcentaje(activo.valor, total)}</span>
          )}
        </div>
      </div>

      <ul className="space-y-0.5 min-w-0">
        {datos.map((d) => {
          const sel = seleccion.includes(d.clave);
          return (
            <li key={d.clave}>
              <button
                type="button"
                disabled={d.clave === OTROS}
                onClick={() => onToggle(d.clave)}
                onMouseEnter={() => setHover(d.clave)}
                onMouseLeave={() => setHover(null)}
                aria-pressed={sel}
                className={cn(
                  'w-full flex items-center gap-2 rounded-md px-2 py-1 text-xs text-left transition-colors',
                  'hover:bg-background disabled:cursor-default',
                  sel && 'bg-primary/5 ring-1 ring-primary/30',
                  haySeleccion && !sel && 'opacity-60',
                )}
              >
                <span
                  className="h-2.5 w-2.5 rounded-sm shrink-0"
                  style={{ background: colorDe(d.clave) }}
                  aria-hidden
                />
                <span className="truncate flex-1 min-w-0" title={d.nombre}>
                  {d.nombre}
                </span>
                <span
                  className="num font-medium whitespace-nowrap"
                  title={formatearMonto(d.valor, moneda)}
                >
                  {formatearCompacto(d.valor, moneda)}
                </span>
                <span className="num text-muted w-10 text-right shrink-0">
                  {porcentaje(d.valor, total)}
                </span>
              </button>
            </li>
          );
        })}
      </ul>
    </div>
  );
}

/** Barra 100% segmentada con su lista (medio de pago, caja, tipo). */
export function BarraComposicion({
  titulo,
  grupos,
  moneda,
  seleccion,
  onToggle,
  color,
}: {
  titulo: string;
  grupos: Grupo[];
  moneda: Moneda;
  seleccion: string[];
  onToggle: (clave: string) => void;
  color: (clave: string) => string;
}) {
  const datos = topConOtros(
    grupos.filter((g) => g.valor > 0),
    5,
  );
  const total = datos.reduce((a, g) => a + g.valor, 0);
  const haySeleccion = seleccion.length > 0;
  const colorDe = (k: string) => (k === OTROS ? COLOR_OTROS : color(k));

  return (
    <div>
      <div className="text-xs font-medium text-muted uppercase tracking-wider mb-2">{titulo}</div>
      {datos.length === 0 ? (
        <div className="text-xs text-muted">Sin datos</div>
      ) : (
        <>
          <div className="flex h-3 rounded-full overflow-hidden gap-[2px] bg-background">
            {datos.map((d) => (
              <button
                key={d.clave}
                type="button"
                disabled={d.clave === OTROS}
                onClick={() => onToggle(d.clave)}
                title={`${d.nombre}: ${formatearMonto(d.valor, moneda)} (${porcentaje(d.valor, total)})`}
                className={cn(
                  'h-full transition-opacity hover:opacity-80',
                  haySeleccion && !seleccion.includes(d.clave) && 'opacity-30',
                )}
                style={{ width: `${(d.valor / total) * 100}%`, background: colorDe(d.clave) }}
                aria-label={d.nombre}
              />
            ))}
          </div>
          <ul className="mt-2 grid grid-cols-1 gap-0.5">
            {datos.map((d) => {
              const sel = seleccion.includes(d.clave);
              return (
                <li key={d.clave}>
                  <button
                    type="button"
                    disabled={d.clave === OTROS}
                    onClick={() => onToggle(d.clave)}
                    aria-pressed={sel}
                    className={cn(
                      'w-full flex items-center gap-2 rounded px-1.5 py-0.5 text-xs text-left hover:bg-background',
                      sel && 'bg-primary/5 ring-1 ring-primary/30',
                      haySeleccion && !sel && 'opacity-60',
                    )}
                  >
                    <span
                      className="h-2 w-2 rounded-sm shrink-0"
                      style={{ background: colorDe(d.clave) }}
                      aria-hidden
                    />
                    <span className="truncate flex-1 min-w-0">{d.nombre}</span>
                    <span className="num text-muted whitespace-nowrap">
                      {formatearCompacto(d.valor, moneda)}
                    </span>
                    <span className="num font-medium w-10 text-right shrink-0">
                      {porcentaje(d.valor, total)}
                    </span>
                  </button>
                </li>
              );
            })}
          </ul>
        </>
      )}
    </div>
  );
}
