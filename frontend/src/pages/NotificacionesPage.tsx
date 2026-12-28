import { useMemo } from 'react';
import { useQuery } from '@tanstack/react-query';
import { useNavigate } from 'react-router-dom';
import { Bell, CheckCircle2 } from 'lucide-react';
import { chequesService, type ChequePorVencer } from '@/services/chequesService';
import { formatearFecha, formatearMonto } from '@/lib/formatters';
import { cn } from '@/lib/utils';

const DIAS_VENTANA = 7;

/**
 * Centro de notificaciones. Por ahora sólo lista cheques por vencer
 * en los próximos 7 días (urgente a ≤3, atención a ≤7). Pensado para
 * sumar otras fuentes más adelante (compromisos, vencimientos
 * recurrentes).
 *
 * Reunión Dani 2026-12-28: la campanita del sidebar linkea acá.
 */
export function NotificacionesPage() {
  const nav = useNavigate();
  const { data: cheques = [], isLoading } = useQuery({
    queryKey: ['cheques', 'por-vencer', DIAS_VENTANA],
    queryFn: () => chequesService.porVencer(DIAS_VENTANA),
    staleTime: 60_000,
  });

  const urgentes = useMemo(() => cheques.filter((c) => diasHasta(c.fechaPago) <= 3), [cheques]);
  const atencion = useMemo(() => cheques.filter((c) => diasHasta(c.fechaPago) > 3), [cheques]);

  return (
    <div className="max-w-3xl mx-auto space-y-6">
      <header className="flex items-start gap-3">
        <div className="h-10 w-10 rounded-full bg-primary/10 text-primary flex items-center justify-center shrink-0">
          <Bell className="h-5 w-5" />
        </div>
        <div>
          <h1 className="text-xl font-semibold">Notificaciones</h1>
          <p className="text-sm text-muted">
            Cheques por vencer en los próximos {DIAS_VENTANA} días. Tocá cualquier
            aviso para ir a la billetera.
          </p>
        </div>
      </header>

      {isLoading ? (
        <div className="rounded-lg border border-border bg-card p-6 text-sm text-muted">
          Cargando avisos…
        </div>
      ) : cheques.length === 0 ? (
        <div className="rounded-lg border border-border bg-card p-8 text-center">
          <div className="inline-flex h-12 w-12 rounded-full bg-success/10 text-success items-center justify-center mb-3">
            <CheckCircle2 className="h-6 w-6" />
          </div>
          <h2 className="font-medium">Todo al día</h2>
          <p className="text-sm text-muted mt-1">
            No hay cheques por vencer en los próximos {DIAS_VENTANA} días.
          </p>
        </div>
      ) : (
        <>
          {urgentes.length > 0 && (
            <Seccion
              titulo="Vencen en 3 días o menos"
              subtitulo="Prioridad alta"
              color="danger"
              items={urgentes}
              onItem={() => nav('/billetera')}
            />
          )}
          {atencion.length > 0 && (
            <Seccion
              titulo={`Vencen en 4 a ${DIAS_VENTANA} días`}
              subtitulo="Para tener en el radar"
              color="warning"
              items={atencion}
              onItem={() => nav('/billetera')}
            />
          )}
        </>
      )}
    </div>
  );
}

function Seccion({
  titulo,
  subtitulo,
  color,
  items,
  onItem,
}: {
  titulo: string;
  subtitulo: string;
  color: 'danger' | 'warning';
  items: ChequePorVencer[];
  onItem: (ch: ChequePorVencer) => void;
}) {
  const header =
    color === 'danger'
      ? 'bg-danger/10 text-danger border-danger/30'
      : 'bg-warning/10 text-warning border-warning/30';
  return (
    <section className="rounded-lg border border-border bg-card overflow-hidden">
      <div className={cn('px-4 py-2.5 border-b flex items-baseline justify-between gap-2', header)}>
        <h2 className="font-medium text-sm">{titulo}</h2>
        <span className="text-[11px] opacity-80">
          {items.length} {items.length === 1 ? 'cheque' : 'cheques'} · {subtitulo}
        </span>
      </div>
      <ul className="divide-y divide-border">
        {items.map((ch) => (
          <Fila key={ch.id} cheque={ch} onClick={() => onItem(ch)} color={color} />
        ))}
      </ul>
    </section>
  );
}

function Fila({
  cheque,
  color,
  onClick,
}: {
  cheque: ChequePorVencer;
  color: 'danger' | 'warning';
  onClick: () => void;
}) {
  const dias = diasHasta(cheque.fechaPago);
  const leyendaDias =
    dias < 0
      ? `Vencido hace ${-dias} día${-dias === 1 ? '' : 's'}`
      : dias === 0
        ? 'Vence hoy'
        : dias === 1
          ? 'Vence mañana'
          : `Vence en ${dias} días`;
  const nombreGirante =
    cheque.tipo === 'TERCERO'
      ? (cheque.librador ?? cheque.titular ?? '—')
      : (cheque.titular ?? '—');
  const chipClass =
    color === 'danger'
      ? 'bg-danger/15 text-danger border-danger/40'
      : 'bg-warning/15 text-warning border-warning/40';
  return (
    <li>
      <button
        type="button"
        onClick={onClick}
        className="w-full text-left px-4 py-3 hover:bg-muted/5 transition-colors flex items-center gap-4"
      >
        <div className="min-w-0 flex-1">
          <div className="font-medium text-sm truncate">
            Cheque N° {cheque.numero}
            {cheque.banco ? <span className="text-muted"> · {cheque.banco}</span> : null}
          </div>
          <div className="text-xs text-muted truncate">
            {cheque.tipo === 'PROPIO' ? 'Propio · a pagar a' : 'Tercero · recibido de'}{' '}
            {nombreGirante}
          </div>
        </div>
        <div className="text-right shrink-0">
          <div className="text-sm font-medium tabular-nums">
            {formatearMonto(cheque.monto, cheque.moneda)}
          </div>
          <div className="text-[11px] text-muted">{formatearFecha(cheque.fechaPago)}</div>
        </div>
        <span
          className={cn(
            'text-[10px] px-2 py-0.5 rounded font-medium whitespace-nowrap border shrink-0',
            chipClass,
          )}
        >
          {leyendaDias}
        </span>
      </button>
    </li>
  );
}

function diasHasta(fechaISO: string): number {
  const hoy = new Date();
  const d = new Date(`${fechaISO}T00:00:00`);
  return Math.round((d.getTime() - hoy.getTime()) / (1000 * 60 * 60 * 24));
}
