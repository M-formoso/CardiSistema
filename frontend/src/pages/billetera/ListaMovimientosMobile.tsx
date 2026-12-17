import { useRef } from 'react';
import { ArrowDownRight, ArrowLeftRight, ArrowUpRight, Check } from 'lucide-react';
import { cn } from '@/lib/utils';
import { formatearMonto } from '@/lib/formatters';
import type { Movimiento } from '@/services/movimientosService';
import type { Seleccion } from './useSeleccion';

const DIAS = ['dom', 'lun', 'mar', 'mié', 'jue', 'vie', 'sáb'];

/** "Hoy", "Ayer" o "mié 10/12" (la fecha del movimiento es un día contable). */
function etiquetaDia(iso: string): string {
  const dia = iso.slice(0, 10);
  const hoy = new Date();
  const hoyIso = hoy.toLocaleDateString('sv-SE');
  const ayer = new Date(hoy.getTime() - 86_400_000).toLocaleDateString('sv-SE');
  if (dia === hoyIso) return 'Hoy';
  if (dia === ayer) return 'Ayer';
  const [y, m, d] = dia.split('-').map(Number);
  const dow = new Date(Date.UTC(y, m - 1, d)).getUTCDay();
  const anio = String(y) === hoyIso.slice(0, 4) ? '' : `/${String(y).slice(2)}`;
  return `${DIAS[dow]} ${String(d).padStart(2, '0')}/${String(m).padStart(2, '0')}${anio}`;
}

/**
 * Movimientos en tarjetas para el celular, agrupados por día. Tocar abre el
 * detalle; mantener apretado entra en modo selección (después cada toque
 * suma o saca).
 */
export function ListaMovimientosMobile({
  movimientos,
  seleccion,
  onDetalle,
  totalObrasActivas,
}: {
  movimientos: Movimiento[];
  seleccion: Seleccion;
  onDetalle: (id: string) => void;
  totalObrasActivas: number;
}) {
  const grupos: Array<{ dia: string; movs: Movimiento[] }> = [];
  for (const m of movimientos) {
    const dia = m.fecha.slice(0, 10);
    const g = grupos[grupos.length - 1];
    if (g && g.dia === dia) g.movs.push(m);
    else grupos.push({ dia, movs: [m] });
  }

  return (
    <div className="md:hidden pb-28">
      {grupos.map((g) => {
        let neto = 0;
        let mixto = false;
        const moneda = g.movs[0]?.moneda ?? 'ARS';
        for (const m of g.movs) {
          if (m.estado !== 'CONFIRMADO') continue;
          if (m.moneda !== moneda) mixto = true;
          const v = Number(m.monto);
          if (m.tipo === 'EGRESO') neto -= v;
          else if (m.tipo === 'INGRESO') neto += v;
        }
        return (
          <section key={g.dia}>
            <header className="sticky top-0 z-10 flex items-baseline justify-between px-4 py-1.5 bg-background/95 backdrop-blur border-y border-border">
              <span className="text-xs font-semibold capitalize">{etiquetaDia(g.dia)}</span>
              {!mixto && neto !== 0 && (
                <span className="text-[11px] num text-muted">
                  {neto < 0 ? '−' : '+'}
                  {formatearMonto(Math.abs(neto), moneda)}
                </span>
              )}
            </header>
            <ul className="divide-y divide-border">
              {g.movs.map((m) => (
                <TarjetaMovimiento
                  key={m.id}
                  m={m}
                  seleccionado={seleccion.tiene(m.id)}
                  modoSeleccion={seleccion.activo}
                  onToggle={() => seleccion.toggle(m)}
                  onDetalle={() => onDetalle(m.id)}
                  totalObrasActivas={totalObrasActivas}
                />
              ))}
            </ul>
          </section>
        );
      })}
    </div>
  );
}

function TarjetaMovimiento({
  m,
  seleccionado,
  modoSeleccion,
  onToggle,
  onDetalle,
  totalObrasActivas,
}: {
  m: Movimiento;
  seleccionado: boolean;
  modoSeleccion: boolean;
  onToggle: () => void;
  onDetalle: () => void;
  totalObrasActivas: number;
}) {
  const timer = useRef<number | null>(null);
  const largo = useRef(false);

  const empezar = () => {
    largo.current = false;
    timer.current = window.setTimeout(() => {
      largo.current = true;
      if (navigator.vibrate) navigator.vibrate(15);
      onToggle();
    }, 450);
  };
  const cancelar = () => {
    if (timer.current) window.clearTimeout(timer.current);
    timer.current = null;
  };

  const egreso = m.tipo === 'EGRESO';
  const ingreso = m.tipo === 'INGRESO';
  const anulado = m.estado !== 'CONFIRMADO';
  const cant = m.imputaciones?.length ?? 0;
  const obra =
    cant === 0
      ? (m.obraIngreso?.nombre ?? null)
      : totalObrasActivas > 2 && cant >= totalObrasActivas - 1
        ? `Gasto general (${cant})`
        : m.imputaciones!.map((i) => i.obra.nombre).join(', ');
  const titulo = m.beneficiario?.nombre ?? m.descripcion ?? m.categoria?.nombre ?? 'Movimiento';
  const norm = (x?: string | null) => (x ?? '').trim().toLowerCase();
  const detalle = [m.categoria?.nombre, m.beneficiario ? m.descripcion : null]
    .filter((x, i, arr): x is string => !!x && norm(x) !== norm(titulo) && arr.findIndex((y) => norm(y) === norm(x)) === i)
    .join(' · ');
  const Icono = egreso ? ArrowDownRight : ingreso ? ArrowUpRight : ArrowLeftRight;

  return (
    <li>
      <button
        type="button"
        onPointerDown={empezar}
        onPointerUp={cancelar}
        onPointerLeave={cancelar}
        onPointerCancel={cancelar}
        onContextMenu={(e) => e.preventDefault()}
        onClick={() => {
          if (largo.current) return; // ya lo resolvió el toque largo
          if (modoSeleccion) onToggle();
          else onDetalle();
        }}
        aria-pressed={modoSeleccion ? seleccionado : undefined}
        className={cn(
          'w-full flex items-center gap-3 px-4 py-3 text-left select-none transition-colors',
          'active:bg-muted/10',
          seleccionado && 'bg-primary/5',
        )}
      >
        <span
          className={cn(
            'h-10 w-10 shrink-0 rounded-full flex items-center justify-center transition-colors',
            seleccionado
              ? 'bg-primary text-primary-foreground'
              : egreso
                ? 'bg-danger/10 text-danger'
                : ingreso
                  ? 'bg-success/10 text-success'
                  : 'bg-muted/10 text-muted',
          )}
          aria-hidden
        >
          {seleccionado ? <Check className="h-5 w-5" strokeWidth={3} /> : <Icono className="h-5 w-5" />}
        </span>

        <span className={cn('flex-1 min-w-0', anulado && 'opacity-60')}>
          <span className={cn('block text-sm font-medium truncate', anulado && 'line-through')}>
            {titulo}
          </span>
          {detalle && <span className="block text-xs text-muted truncate">{detalle}</span>}
          {obra && (
            <span className="mt-1 inline-block max-w-full truncate rounded bg-primary/10 px-1.5 py-0.5 text-[11px] font-medium text-primary">
              {obra}
            </span>
          )}
        </span>

        <span className="shrink-0 text-right">
          <span
            className={cn(
              'block num text-sm font-semibold whitespace-nowrap',
              anulado ? 'text-muted line-through' : egreso ? 'text-danger' : ingreso ? 'text-success' : '',
            )}
          >
            {egreso ? '−' : ingreso ? '+' : ''}
            {formatearMonto(m.monto, m.moneda)}
          </span>
          <span className="block text-[11px] text-muted truncate max-w-[110px]">
            {anulado ? (m.estado === 'ANULADO' ? 'Anulado' : 'Reversa') : m.caja?.nombre}
          </span>
        </span>
      </button>
    </li>
  );
}
