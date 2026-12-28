import { useQuery } from '@tanstack/react-query';
import { Link } from 'react-router-dom';
import { Bell } from 'lucide-react';
import { chequesService } from '@/services/chequesService';
import { cn } from '@/lib/utils';

const DIAS_VENTANA = 7;

/**
 * Icono de campanita en el sidebar / header mobile. Al tocarlo
 * redirige al centro de notificaciones (/notificaciones). Trae el
 * conteo de cheques por vencer para mostrar el badge.
 *
 * Reunión Dani 2026-12-28: la campanita linkea a una sección propia
 * en vez de abrir un dropdown (el dropdown se veía cortado en el
 * sidebar y no quedaba claro).
 */
export function NotificacionesCampanita({ className }: { className?: string }) {
  const { data: cheques = [] } = useQuery({
    queryKey: ['cheques', 'por-vencer', DIAS_VENTANA],
    queryFn: () => chequesService.porVencer(DIAS_VENTANA),
    staleTime: 60_000,
    refetchInterval: 5 * 60_000,
  });

  const count = cheques.length;

  return (
    <Link
      to="/notificaciones"
      aria-label={count > 0 ? `${count} avisos pendientes` : 'Avisos'}
      className={cn(
        'relative p-2 rounded-md hover:bg-muted/10 text-foreground transition-colors inline-flex',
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
    </Link>
  );
}
