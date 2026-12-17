import { useState } from 'react';
import { useMutation, useQuery } from '@tanstack/react-query';
import { toast } from 'sonner';
import { Loader2 } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { MoneyInput } from '@/components/ui/money-input';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '@/components/ui/table';
import { empleadosService } from '@/services/empleadosService';
import { formatearFecha, formatearMonto } from '@/lib/formatters';

/**
 * Dialog "Jornales y actualizaciones" — editar jornal + hora extra +
 * historial. Se usa desde la ficha del empleado y también desde el modal
 * "Editar empleado" (atajo directo sin cambiar de pantalla).
 */
export function ActualizarJornalDialog({
  empleadoId,
  jornalActual,
  valorHoraExtraActual,
  onClose,
  onSaved,
}: {
  empleadoId: string;
  jornalActual: string | null;
  valorHoraExtraActual: string | null;
  onClose: () => void;
  /** Recibe los nuevos valores para que el caller (ej. wizard de
   * certificación) pueda refrescar su state sin re-fetchear. */
  onSaved: (nuevo: { jornal: number; valorHoraExtra: number }) => void;
}) {
  const [jornal, setJornal] = useState(jornalActual ?? '');
  const [vigenteDesde, setVigenteDesde] = useState(() =>
    new Date().toISOString().slice(0, 10),
  );
  const [motivo, setMotivo] = useState('');
  // Hora extra: por defecto se calcula como jornal/8. Si el operario ya tenía
  // un override manual, el input arranca con ese valor para no perderlo al
  // registrar el nuevo jornal.
  const jornalPrevNum = Number(jornalActual ?? 0);
  const hePrevNum = Number(valorHoraExtraActual ?? 0);
  const autoPrev = jornalPrevNum > 0 ? jornalPrevNum / 8 : 0;
  const yaEraManual =
    jornalPrevNum > 0 && Math.abs(hePrevNum - autoPrev) > 0.01;
  const [horaExtra, setHoraExtra] = useState(
    yaEraManual ? String(hePrevNum) : '',
  );
  const horaExtraDerivada = jornal ? Number(jornal) / 8 : null;

  const { data: historial = [], refetch: refetchHistorial, isLoading: cargandoHistorial } =
    useQuery({
      queryKey: ['empleado-jornales', empleadoId],
      queryFn: () => empleadosService.historialJornales(empleadoId),
    });

  const m = useMutation({
    mutationFn: () =>
      empleadosService.actualizarJornal(empleadoId, {
        jornal: Number(jornal),
        valorHoraExtra: horaExtra ? Number(horaExtra) : undefined,
        vigenteDesde,
        motivo: motivo.trim() || undefined,
      }),
    onSuccess: () => {
      toast.success('Jornal actualizado y registrado en el historial');
      const nuevoJornal = Number(jornal);
      const nuevoHE = horaExtra ? Number(horaExtra) : nuevoJornal / 8;
      setMotivo('');
      void refetchHistorial();
      onSaved({ jornal: nuevoJornal, valorHoraExtra: nuevoHE });
    },
    onError: (e) =>
      toast.error(
        (e as { response?: { data?: { message?: string } } }).response?.data?.message ??
          'No se pudo actualizar',
      ),
  });

  return (
    <Dialog open onOpenChange={(v) => !v && onClose()}>
      <DialogContent className="max-w-3xl max-h-[92vh] overflow-y-auto">
        <DialogHeader>
          <DialogTitle>Jornales y actualizaciones</DialogTitle>
          <DialogDescription>
            Registrá un nuevo jornal y revisá el historial completo de cambios.
            Cada actualización queda con fecha y motivo. Para actualizar a
            todo un grupo, usá Configuración → Categorías empleado.
          </DialogDescription>
        </DialogHeader>

        {/* Formulario de nuevo cambio */}
        <form
          onSubmit={(e) => {
            e.preventDefault();
            if (!jornal || Number(jornal) <= 0) return toast.error('Jornal inválido');
            m.mutate();
          }}
          className="space-y-4 border-b border-border pb-5"
        >
          <h3 className="text-sm font-semibold">Nueva actualización</h3>
          <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
            <div className="space-y-2">
              <Label>Nuevo jornal *</Label>
              <MoneyInput value={jornal} onChange={setJornal} required />
              {jornalActual && (
                <p className="text-xs text-muted">
                  Actual: {formatearMonto(jornalActual, 'ARS')}
                </p>
              )}
            </div>
            <div className="space-y-2">
              <Label>Hora extra</Label>
              <MoneyInput
                value={horaExtra}
                onChange={setHoraExtra}
                placeholder={
                  horaExtraDerivada != null
                    ? `Auto: ${horaExtraDerivada.toFixed(0)}`
                    : ''
                }
              />
              <p className="text-xs text-muted">
                {horaExtra
                  ? 'Valor manual (queda fijo para este operario).'
                  : horaExtraDerivada != null
                    ? `Automático: ${formatearMonto(horaExtraDerivada, 'ARS')} (jornal / 8)`
                    : 'Se calcula como jornal / 8 si queda vacío.'}
              </p>
            </div>
            <div className="space-y-2">
              <Label>Vigente desde *</Label>
              <Input
                type="date"
                value={vigenteDesde}
                onChange={(e) => setVigenteDesde(e.target.value)}
                required
              />
            </div>
          </div>
          <div className="space-y-2">
            <Label>Motivo</Label>
            <Input
              value={motivo}
              onChange={(e) => setMotivo(e.target.value)}
              placeholder="Paritarias, ajuste noviembre, promoción…"
            />
          </div>
          <div className="flex justify-end">
            <Button type="submit" disabled={m.isPending}>
              {m.isPending ? (
                <Loader2 className="h-4 w-4 animate-spin" />
              ) : (
                'Registrar actualización'
              )}
            </Button>
          </div>
        </form>

        {/* Historial completo */}
        <div className="space-y-3 pt-2">
          <h3 className="text-sm font-semibold">
            Historial de actualizaciones ({historial.length})
          </h3>
          <div className="rounded-md border border-border overflow-hidden">
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>Fecha vigencia</TableHead>
                  <TableHead className="text-right">Jornal</TableHead>
                  <TableHead className="text-right">Hora extra</TableHead>
                  <TableHead>Motivo</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {cargandoHistorial && (
                  <TableRow>
                    <TableCell colSpan={4} className="text-center text-muted py-6">
                      <Loader2 className="inline h-4 w-4 animate-spin mr-2" />
                      Cargando…
                    </TableCell>
                  </TableRow>
                )}
                {!cargandoHistorial && historial.length === 0 && (
                  <TableRow>
                    <TableCell colSpan={4} className="text-center text-muted py-6">
                      Sin cambios registrados. Al guardar arriba aparece acá.
                    </TableCell>
                  </TableRow>
                )}
                {historial.map((h) => (
                  <TableRow key={h.id}>
                    <TableCell className="text-sm">
                      {formatearFecha(h.vigenteDesde)}
                    </TableCell>
                    <TableCell className="num text-right font-medium">
                      {formatearMonto(h.jornal, 'ARS')}
                    </TableCell>
                    <TableCell className="num text-right text-xs">
                      {h.valorHoraExtra
                        ? formatearMonto(h.valorHoraExtra, 'ARS')
                        : '—'}
                    </TableCell>
                    <TableCell className="text-sm text-muted">{h.motivo ?? '—'}</TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          </div>
        </div>

        <DialogFooter>
          <Button variant="outline" type="button" onClick={onClose}>
            Cerrar
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
