import { useNavigate } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import { AlertTriangle, ChevronRight, Loader2 } from 'lucide-react';
import { cn } from '@/lib/utils';
import { formatearMonto } from '@/lib/formatters';
import { reportesService } from '@/services/reportesService';
import { Vacio } from './comunes';

/**
 * Consumo del monto contratado por obra (histórico completo, no depende del
 * período elegido: el presupuesto se mide contra todo lo gastado).
 */
export function PresupuestoObras({ seleccion }: { seleccion: string[] }) {
  const nav = useNavigate();
  const { data = [], isLoading, isError } = useQuery({
    queryKey: ['reportes', 'gasto-por-obra', 'historico'],
    queryFn: () => reportesService.gastoPorObra({}),
  });

  if (isLoading) {
    return (
      <div className="py-10 text-center text-sm text-muted">
        <Loader2 className="inline h-4 w-4 animate-spin mr-2" />
        Calculando…
      </div>
    );
  }
  if (isError) return <Vacio texto="No se pudo calcular el presupuesto." />;

  const conContrato = data
    .filter((o) => o.contratado && Number(o.contratado) > 0 && o.monedaContrato)
    .filter((o) => seleccion.length === 0 || seleccion.includes(o.obraId))
    .sort((a, b) => Number(b.porcentajeConsumido ?? 0) - Number(a.porcentajeConsumido ?? 0));

  if (conContrato.length === 0) {
    return (
      <Vacio
        texto={
          seleccion.length
            ? 'Las obras elegidas no tienen monto contratado cargado.'
            : 'Ninguna obra tiene monto contratado cargado. Se carga desde Obras.'
        }
      />
    );
  }

  return (
    <ul className="space-y-3">
      {conContrato.map((o) => {
        const pct = Number(o.porcentajeConsumido ?? 0);
        const moneda = o.monedaContrato!;
        const gastado = moneda === 'USD' ? o.gastadoUsd : o.gastadoArs;
        const estado = pct >= 100 ? 'danger' : pct >= 80 ? 'warning' : 'ok';
        return (
          <li key={o.obraId}>
            <button
              type="button"
              onClick={() => nav(`/reportes/obras/${o.obraId}`)}
              className="group w-full text-left rounded-md px-2 py-1.5 hover:bg-background"
            >
              <div className="flex items-baseline justify-between gap-3 text-xs mb-1.5">
                <span className="font-medium truncate flex items-center gap-1">
                  {o.nombre}
                  <ChevronRight className="h-3 w-3 text-muted opacity-0 group-hover:opacity-100 transition-opacity" />
                </span>
                <span
                  className={cn(
                    'num font-semibold flex items-center gap-1 shrink-0',
                    estado === 'danger' && 'text-danger',
                    estado === 'warning' && 'text-warning',
                  )}
                >
                  {estado !== 'ok' && <AlertTriangle className="h-3 w-3" aria-hidden />}
                  {pct.toFixed(1).replace('.', ',')}%
                  {estado === 'danger' && <span className="font-normal">excedido</span>}
                </span>
              </div>
              <div className="relative h-2.5 rounded-full bg-background overflow-hidden">
                <div
                  className={cn(
                    'h-full rounded-full transition-all duration-500',
                    estado === 'danger'
                      ? 'bg-danger'
                      : estado === 'warning'
                        ? 'bg-warning'
                        : 'bg-primary',
                  )}
                  style={{ width: `${Math.min(pct, 100)}%` }}
                />
              </div>
              <div className="flex justify-between text-[11px] text-muted mt-1 num">
                <span>Gastado {formatearMonto(gastado, moneda)}</span>
                <span>
                  {Number(o.restante) >= 0 ? 'Restan ' : 'Excede '}
                  {formatearMonto(Math.abs(Number(o.restante)), moneda)} de{' '}
                  {formatearMonto(o.contratado!, moneda)}
                </span>
              </div>
            </button>
          </li>
        );
      })}
    </ul>
  );
}
