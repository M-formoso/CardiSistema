import { useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { useNavigate } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import { Bell } from 'lucide-react';
import { chequesService, type ChequePorVencer } from '@/services/chequesService';
import { formatearFecha, formatearMonto } from '@/lib/formatters';
import { cn } from '@/lib/utils';

const DIAS_VENTANA = 7;

/**
 * Icono de campanita con un dropdown que lista los avisos del sistema.
 * Por ahora sólo trae cheques por vencer (en cartera / emitidos con
 * fechaPago dentro de los próximos 7 días). Se pensó para sumar otras
 * fuentes más adelante (compromisos, vencimientos recurrentes).
 *
 * Reunión Dani 2026-12-28: avisar a 3 y 7 días. 3 pinta rojo, 7 amarillo.
 */
export function NotificacionesCampanita({ className }: { className?: string }) {
  const [abierto, setAbierto] = useState(false);
  const [pos, setPos] = useState<{ top: number; right: number } | null>(null);
  const btn = useRef<HTMLButtonElement>(null);
  const panel = useRef<HTMLDivElement>(null);
  const nav = useNavigate();

  const { data: cheques = [] } = useQuery({
    queryKey: ['cheques', 'por-vencer', DIAS_VENTANA],
    queryFn: () => chequesService.porVencer(DIAS_VENTANA),
    staleTime: 60_000,
    refetchInterval: 5 * 60_000,
  });

  const count = cheques.length;

  useEffect(() => {
    if (!abierto) {
      setPos(null);
      return;
    }
    const r = btn.current?.getBoundingClientRect();
    if (!r) return;
    setPos({ top: r.bottom + 6, right: window.innerWidth - r.right });
    const cerrar = (e: Event) => {
      const t = e.target as Node;
      if (btn.current?.contains(t) || panel.current?.contains(t)) return;
      setAbierto(false);
    };
    const esc = (e: KeyboardEvent) => e.key === 'Escape' && setAbierto(false);
    document.addEventListener('mousedown', cerrar);
    document.addEventListener('keydown', esc);
    return () => {
      document.removeEventListener('mousedown', cerrar);
      document.removeEventListener('keydown', esc);
    };
  }, [abierto]);

  return (
    <>
      <button
        ref={btn}
        type="button"
        aria-label={count > 0 ? `${count} avisos pendientes` : 'Avisos'}
        onClick={() => setAbierto((v) => !v)}
        className={cn(
          'relative p-2 rounded-md hover:bg-muted/10 text-foreground transition-colors',
          className,
        )}
      >
        <Bell className="h-5 w-5" />
        {count > 0 && (
          <span
            className="absolute -top-0.5 -right-0.5 min-w-[18px] h-[18px] px-1 rounded-full bg-danger text-white text-[10px] font-bold flex items-center justify-center shadow"
            aria-hidden
          >
            {count > 99 ? '99+' : count}
          </span>
        )}
      </button>
      {abierto && pos &&
        createPortal(
          <div
            ref={panel}
            style={{ top: pos.top, right: pos.right }}
            className="fixed z-50 w-[360px] max-w-[calc(100vw-1rem)] bg-card border border-border rounded-lg shadow-xl overflow-hidden"
          >
            <div className="px-4 py-3 border-b border-border flex items-center justify-between">
              <div>
                <h3 className="font-semibold text-sm">Avisos</h3>
                <p className="text-[11px] text-muted">
                  Cheques por vencer en los próximos {DIAS_VENTANA} días
                </p>
              </div>
            </div>
            {count === 0 ? (
              <div className="px-4 py-6 text-center text-xs text-muted">
                Nada por vencer. Todo al día.
              </div>
            ) : (
              <ul className="max-h-[70vh] overflow-y-auto divide-y divide-border">
                {cheques.map((ch) => (
                  <ListaItem
                    key={ch.id}
                    cheque={ch}
                    onClick={() => {
                      setAbierto(false);
                      nav('/billetera');
                    }}
                  />
                ))}
              </ul>
            )}
          </div>,
          document.body,
        )}
    </>
  );
}

function ListaItem({
  cheque,
  onClick,
}: {
  cheque: ChequePorVencer;
  onClick: () => void;
}) {
  const hoy = new Date();
  const fp = new Date(`${cheque.fechaPago}T00:00:00`);
  const dias = Math.round((fp.getTime() - hoy.getTime()) / (1000 * 60 * 60 * 24));
  const urgente = dias <= 3;
  const nombreGirante =
    cheque.tipo === 'TERCERO'
      ? (cheque.librador ?? cheque.titular ?? '—')
      : (cheque.titular ?? '—');
  const leyendaDias =
    dias < 0 ? `Vencido hace ${-dias} día${-dias === 1 ? '' : 's'}`
    : dias === 0 ? 'Vence hoy'
    : dias === 1 ? 'Vence mañana'
    : `Vence en ${dias} días`;
  return (
    <li>
      <button
        type="button"
        onClick={onClick}
        className="w-full text-left px-4 py-3 hover:bg-muted/5 transition-colors"
      >
        <div className="flex items-start justify-between gap-2">
          <div className="min-w-0">
            <div className="text-sm font-medium truncate">
              Cheque N° {cheque.numero}
              {cheque.banco ? <span className="text-muted"> · {cheque.banco}</span> : null}
            </div>
            <div className="text-xs text-muted truncate">
              {cheque.tipo === 'PROPIO' ? 'Propio · a pagar a' : 'Tercero · recibido de'} {nombreGirante}
            </div>
          </div>
          <div className="text-xs font-medium whitespace-nowrap">
            {formatearMonto(cheque.monto, cheque.moneda)}
          </div>
        </div>
        <div className="mt-1 flex items-center justify-between gap-2">
          <span className="text-[11px] text-muted">
            {formatearFecha(cheque.fechaPago)}
          </span>
          <span
            className={cn(
              'text-[10px] px-1.5 py-0.5 rounded font-medium',
              urgente
                ? 'bg-danger/15 text-danger border border-danger/40'
                : 'bg-warning/15 text-warning border border-warning/40',
            )}
          >
            {leyendaDias}
          </span>
        </div>
      </button>
    </li>
  );
}
