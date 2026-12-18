import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { toast } from 'sonner';
import { Loader2, RotateCcw, Trash2 } from 'lucide-react';
import { Button } from '@/components/ui/button';
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '@/components/ui/table';
import { movimientosService } from '@/services/movimientosService';
import { formatearFecha, formatearMonto } from '@/lib/formatters';

/**
 * Papelera de movimientos (B5/B6 — acta 2026-12-10).
 * Lista los movimientos eliminados por un admin. Botón "Restaurar" vuelve el
 * movimiento a la billetera (y recompone el saldo). Certificaciones aún no
 * tienen papelera — próxima iteración.
 */
export function PapeleraPage() {
  const qc = useQueryClient();
  const { data: items = [], isLoading } = useQuery({
    queryKey: ['papelera-movimientos'],
    queryFn: () => movimientosService.papelera(),
  });

  const restaurarMut = useMutation({
    mutationFn: (id: string) => movimientosService.restaurar(id),
    onSuccess: () => {
      toast.success('Movimiento restaurado');
      qc.invalidateQueries({ queryKey: ['papelera-movimientos'] });
      qc.invalidateQueries({ queryKey: ['movimientos'] });
      qc.invalidateQueries({ queryKey: ['saldos'] });
      qc.invalidateQueries({ queryKey: ['certificaciones'] });
      qc.invalidateQueries({ queryKey: ['liquidaciones'] });
    },
    onError: (e) =>
      toast.error(
        (e as { response?: { data?: { message?: string } } }).response?.data?.message ??
          'No se pudo restaurar',
      ),
  });

  return (
    <div className="space-y-4">
      <div>
        <h1 className="text-2xl font-bold tracking-tight flex items-center gap-2">
          <Trash2 className="h-6 w-6" /> Papelera
        </h1>
        <p className="text-sm text-muted">
          Movimientos eliminados. Se pueden restaurar y vuelven a la billetera. Los que no
          se restauren se purgan automáticamente después de 30 días.
        </p>
      </div>

      <div className="rounded-lg border border-border bg-card">
        <Table>
          <TableHeader>
            <TableRow>
              <TableHead>Eliminado</TableHead>
              <TableHead>Fecha mov.</TableHead>
              <TableHead>Caja</TableHead>
              <TableHead className="text-right pr-3">Monto</TableHead>
              <TableHead>Descripción</TableHead>
              <TableHead>Motivo</TableHead>
              <TableHead>Por</TableHead>
              <TableHead></TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {isLoading && (
              <TableRow>
                <TableCell colSpan={8} className="text-center text-muted py-8">
                  <Loader2 className="inline h-4 w-4 animate-spin mr-2" /> Cargando…
                </TableCell>
              </TableRow>
            )}
            {!isLoading && items.length === 0 && (
              <TableRow>
                <TableCell colSpan={8} className="text-center text-muted py-10">
                  La papelera está vacía.
                </TableCell>
              </TableRow>
            )}
            {items.map((m) => (
              <TableRow key={m.id}>
                <TableCell className="text-xs text-muted">
                  {formatearFecha(m.deletedAt)}
                </TableCell>
                <TableCell className="text-xs">{formatearFecha(m.fecha)}</TableCell>
                <TableCell className="text-xs">{m.caja?.nombre ?? '—'}</TableCell>
                <TableCell
                  className={`num text-right pr-3 whitespace-nowrap tabular-nums ${
                    m.tipo === 'INGRESO'
                      ? 'text-success'
                      : m.tipo === 'EGRESO'
                        ? 'text-danger'
                        : ''
                  }`}
                >
                  {formatearMonto(m.monto, m.moneda)}
                </TableCell>
                <TableCell className="text-xs max-w-xs truncate">
                  {m.descripcion ?? '—'}
                </TableCell>
                <TableCell className="text-xs text-muted">
                  {m.deletedReason ?? '—'}
                </TableCell>
                <TableCell className="text-xs text-muted">
                  {m.deletedBy?.nombre ?? '—'}
                </TableCell>
                <TableCell>
                  <Button
                    variant="outline"
                    size="sm"
                    onClick={() => restaurarMut.mutate(m.id)}
                    disabled={restaurarMut.isPending}
                  >
                    <RotateCcw className="h-3 w-3 mr-1" />
                    Restaurar
                  </Button>
                </TableCell>
              </TableRow>
            ))}
          </TableBody>
        </Table>
      </div>
    </div>
  );
}
