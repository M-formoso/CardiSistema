import { useState } from 'react';
import { toast } from 'sonner';
import { ArrowDownRight, ArrowUpRight, Check, CheckCheck, Loader2, Printer, X } from 'lucide-react';
import { cn } from '@/lib/utils';
import { formatearMonto } from '@/lib/formatters';
import { formatearCompacto } from '@/pages/reportes/analitica/agregaciones';
import { FitText } from '@/components/ui/fit-text';
import { movimientosService, type Movimiento } from '@/services/movimientosService';
import type { Seleccion } from './useSeleccion';

/**
 * Casilla redonda. Oculta hasta que se pasa el mouse por la fila (`group`)
 * o hasta que hay algo seleccionado (modo selección).
 */
export function CasillaSeleccion({
  marcada,
  visible,
  parcial,
  onClick,
  etiqueta = 'Seleccionar movimiento',
}: {
  marcada: boolean;
  /** Fuerza que se vea (modo selección activo). */
  visible: boolean;
  /** Algunos sí, otros no (casilla "toda la página"). */
  parcial?: boolean;
  onClick: (e: React.MouseEvent) => void;
  etiqueta?: string;
}) {
  return (
    <button
      type="button"
      role="checkbox"
      aria-checked={parcial ? 'mixed' : marcada}
      aria-label={etiqueta}
      title={etiqueta}
      onClick={(e) => {
        e.stopPropagation();
        onClick(e);
      }}
      className={cn(
        'h-[18px] w-[18px] shrink-0 rounded-full border flex items-center justify-center transition-all',
        'focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:opacity-100',
        marcada || parcial
          ? 'bg-primary border-primary text-primary-foreground scale-100'
          : 'border-muted/50 bg-card hover:border-primary',
        !marcada && !parcial && !visible && 'opacity-0 group-hover:opacity-100',
      )}
    >
      {marcada && <Check className="h-3 w-3" strokeWidth={3} />}
      {parcial && !marcada && <span className="h-0.5 w-2 rounded bg-primary-foreground" />}
    </button>
  );
}

/**
 * Barra fija abajo con la suma de lo seleccionado. Reemplaza al panel
 * flotante arrastrable: siempre en el mismo lugar, no tapa la tabla y se
 * lee de un vistazo.
 */
export function BarraSeleccion({
  seleccion,
  visibles,
}: {
  seleccion: Seleccion;
  visibles: Movimiento[];
}) {
  const movs = [...seleccion.seleccionados.values()];
  let ingArs = 0;
  let egrArs = 0;
  let ingUsd = 0;
  let egrUsd = 0;
  let ignorados = 0;
  for (const m of movs) {
    if (m.estado !== 'CONFIRMADO' || (m.tipo !== 'INGRESO' && m.tipo !== 'EGRESO')) {
      ignorados++;
      continue;
    }
    if (m.tipo === 'INGRESO') {
      ingArs += Number(m.montoArs);
      ingUsd += Number(m.montoUsd);
    } else {
      egrArs += Number(m.montoArs);
      egrUsd += Number(m.montoUsd);
    }
  }
  const netoArs = ingArs - egrArs;
  const netoUsd = ingUsd - egrUsd;
  const faltanEnPagina = visibles.filter((m) => !seleccion.tiene(m.id));
  const n = movs.length;
  const [imprimiendo, setImprimiendo] = useState(false);

  // PDF solo con lo seleccionado (el "Imprimir" de arriba imprime todo lo filtrado).
  const imprimirSeleccionados = async () => {
    setImprimiendo(true);
    try {
      const blob = await movimientosService.pdfBlob({ ids: movs.map((m) => m.id) });
      const url = URL.createObjectURL(blob);
      window.open(url, '_blank');
      setTimeout(() => URL.revokeObjectURL(url), 30_000);
    } catch {
      toast.error('No se pudo generar el PDF');
    } finally {
      setImprimiendo(false);
    }
  };

  return (
    <div
      role="region"
      aria-label="Suma de movimientos seleccionados"
      className={cn(
        'fixed z-40 left-1/2 -translate-x-1/2 bottom-20 md:bottom-16',
        'w-[calc(100%-1.5rem)] md:w-[min(840px,calc(100vw-3rem))]',
        'rounded-2xl bg-accent text-accent-foreground shadow-2xl ring-1 ring-white/10',
        'animate-in fade-in slide-in-from-bottom-4 duration-200',
      )}
    >
      <div className="flex flex-col md:flex-row md:items-stretch">
        {/* Cantidad + acciones */}
        <div className="flex items-center gap-2 px-4 py-2.5 md:py-3 md:border-r border-white/10 md:shrink-0">
          <span className="inline-flex h-7 min-w-7 px-2 items-center justify-center rounded-full bg-primary text-primary-foreground text-xs font-bold num">
            {n}
          </span>
          <span className="text-sm font-medium whitespace-nowrap">
            seleccionado{n === 1 ? '' : 's'}
          </span>
          <div className="ml-auto md:ml-3 flex items-center gap-1">
            <button
              type="button"
              onClick={imprimirSeleccionados}
              disabled={imprimiendo}
              className="inline-flex items-center gap-1 rounded-md bg-primary px-2.5 py-1 text-xs font-medium text-primary-foreground hover:bg-primary/90 disabled:opacity-60"
              title="PDF solo con los movimientos seleccionados"
            >
              {imprimiendo ? (
                <Loader2 className="h-3.5 w-3.5 animate-spin" />
              ) : (
                <Printer className="h-3.5 w-3.5" />
              )}
              <span className="whitespace-nowrap">Imprimir</span>
            </button>
            {faltanEnPagina.length > 0 && (
              <button
                type="button"
                onClick={() => seleccion.agregarVarios(visibles)}
                className="inline-flex items-center gap-1 rounded-md px-2 py-1 text-xs text-white/80 hover:bg-white/10 hover:text-white"
                title="Sumar todos los movimientos de esta página"
              >
                <CheckCheck className="h-3.5 w-3.5" />
                <span className="hidden sm:inline whitespace-nowrap">Toda la página</span>
              </button>
            )}
            <button
              type="button"
              onClick={seleccion.limpiar}
              className="inline-flex items-center gap-1 rounded-md px-2 py-1 text-xs text-white/80 hover:bg-white/10 hover:text-white"
              title="Quitar la selección (Esc)"
            >
              <X className="h-3.5 w-3.5" />
              <span className="hidden sm:inline">Limpiar</span>
            </button>
          </div>
        </div>

        {/* Totales */}
        <div className="grid grid-cols-3 flex-1 min-w-0 border-t md:border-t-0 border-white/10">
          <Total
            etiqueta="Egresos"
            icono={<ArrowDownRight className="h-3.5 w-3.5" aria-hidden />}
            ars={egrArs}
            usd={egrUsd}
            signo="−"
          />
          <Total
            etiqueta="Ingresos"
            icono={<ArrowUpRight className="h-3.5 w-3.5" aria-hidden />}
            ars={ingArs}
            usd={ingUsd}
            signo="+"
          />
          <Total etiqueta="Neto" ars={netoArs} usd={netoUsd} destacado />
        </div>
      </div>
      {ignorados > 0 && (
        <div className="px-4 pb-2 -mt-1 text-[10px] text-white/50">
          {ignorados} no {ignorados === 1 ? 'suma' : 'suman'} (anulados, reversas o
          transferencias)
        </div>
      )}
    </div>
  );
}

function Total({
  etiqueta,
  icono,
  ars,
  usd,
  signo,
  destacado,
}: {
  etiqueta: string;
  icono?: React.ReactNode;
  ars: number;
  usd: number;
  signo?: string;
  destacado?: boolean;
}) {
  const s = ars === 0 ? '' : (signo ?? (ars < 0 ? '−' : '+'));
  return (
    <div
      className={cn(
        'px-3 md:px-4 py-2 md:py-3 min-w-0 overflow-hidden',
        destacado && 'bg-white/[0.06] rounded-br-2xl md:rounded-r-2xl',
      )}
    >
      <div className="flex items-center gap-1 text-[10px] uppercase tracking-wider text-white/60">
        {icono}
        {etiqueta}
      </div>
      <div
        className={cn(
          'num whitespace-nowrap',
          destacado ? 'text-sm md:text-base font-bold' : 'text-[13px] md:text-sm font-semibold',
        )}
        title={formatearMonto(Math.abs(ars), 'ARS')}
      >
        {/* Escritorio: monto completo que se achica hasta entrar (nunca se
            corta). Celular: formato corto ("$ 4,6 M"). */}
        <div className="hidden md:block min-w-0">
          <FitText maxSize={destacado ? 16 : 14} minSize={10} className="font-[inherit]">
            {s && `${s} `}
            {formatearMonto(Math.abs(ars), 'ARS')}
          </FitText>
        </div>
        <span className="md:hidden">
          {s && <span className="mr-0.5">{s}</span>}
          {formatearCompacto(Math.abs(ars), 'ARS')}
        </span>
      </div>
      <div className="num text-[11px] text-white/55 whitespace-nowrap truncate">
        {s}
        {formatearMonto(Math.abs(usd), 'USD')}
      </div>
    </div>
  );
}
