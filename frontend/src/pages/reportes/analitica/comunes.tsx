import type { ReactNode } from 'react';
import { cn } from '@/lib/utils';
import { formatearMonto } from '@/lib/formatters';
import type { Moneda } from './agregaciones';

export function TarjetaGrafico({
  titulo,
  subtitulo,
  acciones,
  children,
  className,
}: {
  titulo: string;
  subtitulo?: ReactNode;
  acciones?: ReactNode;
  children: ReactNode;
  className?: string;
}) {
  return (
    <section
      className={cn(
        'rounded-xl border border-border bg-card text-card-foreground shadow-sm flex flex-col min-w-0',
        className,
      )}
    >
      <header className="flex items-start justify-between gap-3 px-5 pt-4 pb-2 flex-wrap">
        <div className="min-w-0">
          <h3 className="text-sm font-semibold tracking-tight">{titulo}</h3>
          {subtitulo && <p className="text-xs text-muted mt-0.5">{subtitulo}</p>}
        </div>
        {acciones && <div className="flex items-center gap-2 flex-wrap">{acciones}</div>}
      </header>
      <div className="px-5 pb-5 flex-1 min-h-0">{children}</div>
    </section>
  );
}

/** Control segmentado chico (granularidad, moneda, modo). */
export function Segmentado<T extends string>({
  opciones,
  valor,
  onChange,
  tam = 'sm',
  ariaLabel,
}: {
  opciones: Array<{ valor: T; label: string }>;
  valor: T | undefined;
  onChange: (v: T) => void;
  tam?: 'sm' | 'md';
  ariaLabel?: string;
}) {
  return (
    <div
      role="radiogroup"
      aria-label={ariaLabel}
      className="inline-flex max-w-full overflow-x-auto items-center rounded-lg bg-background border border-border p-0.5"
    >
      {opciones.map((o) => {
        const activo = o.valor === valor;
        return (
          <button
            key={o.valor}
            type="button"
            role="radio"
            aria-checked={activo}
            onClick={() => onChange(o.valor)}
            className={cn(
              'rounded-md font-medium transition-colors whitespace-nowrap',
              tam === 'sm' ? 'px-2.5 py-1 text-xs' : 'px-3 py-1.5 text-sm',
              activo
                ? 'bg-card text-foreground shadow-sm ring-1 ring-border'
                : 'text-muted hover:text-foreground',
            )}
          >
            {o.label}
          </button>
        );
      })}
    </div>
  );
}

export function Vacio({ texto = 'Sin gastos para estos filtros.' }: { texto?: string }) {
  return (
    <div className="h-full min-h-[160px] flex items-center justify-center text-sm text-muted text-center px-4">
      {texto}
    </div>
  );
}

/** Contenido del tooltip de Recharts con el estilo del sistema. */
export function TooltipGrafico({
  active,
  payload,
  label,
  moneda,
  mostrarTotal,
}: {
  active?: boolean;
  payload?: Array<{ name?: string; value?: number; color?: string; dataKey?: string | number }>;
  label?: string;
  moneda: Moneda;
  mostrarTotal?: boolean;
}) {
  if (!active || !payload?.length) return null;
  const items = payload.filter((p) => (p.value ?? 0) !== 0).slice().reverse();
  const total = payload.reduce((a, p) => a + (p.value ?? 0), 0);
  return (
    <div className="rounded-lg border border-border bg-card shadow-lg px-3 py-2 text-xs min-w-[180px]">
      {label && <div className="font-semibold mb-1.5">{label}</div>}
      {items.length === 0 && <div className="text-muted">Sin gastos</div>}
      <div className="space-y-1">
        {items.map((p) => (
          <div key={String(p.dataKey)} className="flex items-center justify-between gap-4">
            <span className="flex items-center gap-1.5 min-w-0">
              <span
                className="h-2.5 w-2.5 rounded-sm shrink-0"
                style={{ background: p.color }}
                aria-hidden
              />
              <span className="truncate text-muted">{p.name}</span>
            </span>
            <span className="num font-medium">{formatearMonto(p.value ?? 0, moneda)}</span>
          </div>
        ))}
      </div>
      {mostrarTotal && items.length > 1 && (
        <div className="flex justify-between gap-4 border-t border-border mt-1.5 pt-1.5 font-semibold">
          <span>Total</span>
          <span className="num">{formatearMonto(total, moneda)}</span>
        </div>
      )}
    </div>
  );
}

/** Leyenda HTML (identidad nunca solo por color: nombre + muestra). */
export function Leyenda({
  items,
}: {
  items: Array<{ clave: string; nombre: string; color: string }>;
}) {
  return (
    <ul className="flex flex-wrap gap-x-4 gap-y-1 text-xs text-muted">
      {items.map((i) => (
        <li key={i.clave} className="flex items-center gap-1.5">
          <span className="h-2.5 w-2.5 rounded-sm" style={{ background: i.color }} aria-hidden />
          {i.nombre}
        </li>
      ))}
    </ul>
  );
}

export const ESTILO_EJE = {
  stroke: 'hsl(var(--muted))',
  fontSize: 11,
  tickLine: false,
  axisLine: false,
} as const;
