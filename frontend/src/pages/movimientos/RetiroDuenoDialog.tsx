import { useState } from 'react';
import { useMutation, useQuery } from '@tanstack/react-query';
import { toast } from 'sonner';
import { Loader2 } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { MoneyInput } from '@/components/ui/money-input';
import { Combobox } from '@/components/ui/combobox';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import { Textarea } from '@/components/ui/textarea';
import { movimientosService, type MedioPago } from '@/services/movimientosService';
import { cajasService } from '@/services/cajasService';
import { obrasService } from '@/services/obrasService';
import { categoriasService } from '@/services/categoriasService';

/**
 * Dialog chico para cargar un retiro de dueño/socio.
 * Crea un egreso con categoría "Retiro de dueños" (tipo GENERAL) y, por
 * defecto, sin obra explícita — el backend lo imputa a la obra "General".
 * El usuario puede elegir una obra concreta si quiere.
 *
 * Reunión Marcelo 2026-12-17.
 */
export function RetiroDuenoDialog({
  open,
  onOpenChange,
  onCreated,
}: {
  open: boolean;
  onOpenChange: (v: boolean) => void;
  onCreated: () => void;
}) {
  const [fecha, setFecha] = useState(() => new Date().toISOString().slice(0, 10));
  const [cajaId, setCajaId] = useState('');
  const [monto, setMonto] = useState('');
  const [medioPago, setMedioPago] = useState<MedioPago>('EFECTIVO');
  const [obraId, setObraId] = useState('');
  const [descripcion, setDescripcion] = useState('');

  const { data: cajas = [] } = useQuery({
    queryKey: ['cajas', 'activas'],
    queryFn: () => cajasService.list(true),
    enabled: open,
  });
  const { data: obras = [] } = useQuery({
    queryKey: ['obras', { activo: true }],
    queryFn: () => obrasService.list({ activo: true }),
    enabled: open,
  });
  const { data: categorias = [] } = useQuery({
    queryKey: ['categorias', { tipo: 'GENERAL', soloActivas: true }],
    queryFn: () => categoriasService.list({ tipo: 'GENERAL', soloActivas: true }),
    enabled: open,
  });

  /** Busca la categoría "Retiro de dueños" por código (lo define el seed /
   * migration). Fallback: por nombre. Si no está, se avisa. */
  const categoriaRetiro = categorias.find(
    (c) => c.codigo === 'RET_DUE' || c.nombre.toLowerCase().includes('retiro'),
  );

  const m = useMutation({
    mutationFn: () => {
      if (!cajaId) throw new Error('Elegí la caja');
      if (!monto || Number(monto) <= 0) throw new Error('Monto inválido');
      if (!categoriaRetiro) {
        throw new Error(
          'Falta la categoría "Retiro de dueños". Avisá al administrador.',
        );
      }
      return movimientosService.crearEgreso({
        fecha,
        cajaId,
        monto: Number(monto),
        medioPago,
        categoriaId: categoriaRetiro.id,
        descripcion: descripcion.trim() || 'Retiro de dueño',
        imputaciones: obraId
          ? [{ obraId, monto: Number(monto) }]
          : undefined, // sin obra → backend imputa a General
      });
    },
    onSuccess: () => {
      toast.success('Retiro registrado');
      resetForm();
      onCreated();
    },
    onError: (err) =>
      toast.error(
        (err as { response?: { data?: { message?: string } } }).response?.data?.message ??
          (err as Error).message ??
          'No se pudo registrar',
      ),
  });

  function resetForm() {
    setCajaId('');
    setMonto('');
    setObraId('');
    setDescripcion('');
    setMedioPago('EFECTIVO');
    setFecha(new Date().toISOString().slice(0, 10));
  }

  const cajaSel = cajas.find((c) => c.id === cajaId);

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-md">
        <DialogHeader>
          <DialogTitle>Retiro de dueño</DialogTitle>
          <DialogDescription>
            Carga un egreso con categoría "Retiro de dueños". Si no elegís
            obra, queda imputado a "General".
          </DialogDescription>
        </DialogHeader>

        <form
          onSubmit={(e) => {
            e.preventDefault();
            m.mutate();
          }}
          className="space-y-3"
        >
          <div className="grid grid-cols-2 gap-3">
            <div className="space-y-1">
              <Label>Fecha *</Label>
              <Input
                type="date"
                value={fecha}
                onChange={(e) => setFecha(e.target.value)}
                required
              />
            </div>
            <div className="space-y-1">
              <Label>Monto *</Label>
              <MoneyInput value={monto} onChange={setMonto} required />
              {cajaSel && (
                <p className="text-[11px] text-muted">
                  Moneda {cajaSel.moneda}
                </p>
              )}
            </div>
          </div>

          <div className="space-y-1">
            <Label>Caja *</Label>
            <Combobox
              options={cajas.map((c) => ({
                value: c.id,
                label: c.nombre,
                hint: c.moneda,
              }))}
              value={cajaId}
              onChange={setCajaId}
              placeholder="Elegí caja…"
              searchPlaceholder="Buscar caja…"
            />
          </div>

          <div className="space-y-1">
            <Label>Medio de pago *</Label>
            <Combobox
              options={[
                { value: 'EFECTIVO', label: 'Efectivo' },
                { value: 'TRANSFERENCIA', label: 'Transferencia' },
                { value: 'CHEQUE_PROPIO', label: 'Cheque propio' },
                { value: 'CHEQUE_TERCERO', label: 'Cheque de tercero' },
              ]}
              value={medioPago}
              onChange={(v) => setMedioPago(v as MedioPago)}
              placeholder="Elegí medio…"
            />
          </div>

          <div className="space-y-1">
            <Label>Obra (opcional)</Label>
            <Combobox
              options={obras.map((o) => ({
                value: o.id,
                label: o.nombre,
                hint: o.tipo,
              }))}
              value={obraId}
              onChange={setObraId}
              allLabel="General (por defecto)"
              placeholder="General (por defecto)"
              searchPlaceholder="Buscar obra…"
            />
            <p className="text-[11px] text-muted">
              Si lo dejás vacío, se imputa a la obra "General".
            </p>
          </div>

          <div className="space-y-1">
            <Label>Descripción (opcional)</Label>
            <Textarea
              value={descripcion}
              onChange={(e) => setDescripcion(e.target.value)}
              rows={2}
              placeholder="Ej. retiro semana, retiro Juan Pablo…"
            />
          </div>

          <DialogFooter>
            <Button
              type="button"
              variant="outline"
              onClick={() => onOpenChange(false)}
            >
              Cancelar
            </Button>
            <Button
              type="submit"
              disabled={m.isPending || !cajaId || !monto || Number(monto) <= 0}
            >
              {m.isPending ? (
                <Loader2 className="h-4 w-4 animate-spin" />
              ) : (
                'Registrar retiro'
              )}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
