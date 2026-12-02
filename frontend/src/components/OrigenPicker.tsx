import { useMemo, useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { toast } from 'sonner';
import { Loader2 } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Combobox, type ComboboxOption } from '@/components/ui/combobox';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import { empresasService, type Empresa } from '@/services/empresasService';

/**
 * Selector de "Origen" (quién nos paga). Reunión Dani 2/12: unificamos
 * — usamos la tabla Empresa en todo el sistema (empleados + origen de
 * ingresos/cheques). Antes esto usaba Beneficiario(EMPRESA_PAGADORA)
 * que era una entidad paralela.
 *
 * El valor devuelto es `empresaId`. Alta inline con botón "+" al lado.
 */
export function OrigenPicker({
  value,
  onChange,
  label = 'Origen (empresa que paga)',
}: {
  value: string;
  onChange: (v: string) => void;
  label?: string;
}) {
  const qc = useQueryClient();
  const [nuevoOpen, setNuevoOpen] = useState(false);

  const { data: empresas = [] } = useQuery({
    queryKey: ['empresas', { activo: true }],
    queryFn: () => empresasService.list({ activo: true }),
  });

  const opts = useMemo<ComboboxOption[]>(
    () => empresas.map((e) => ({ value: e.id, label: e.nombre, hint: e.cuit ?? undefined })),
    [empresas],
  );

  return (
    <div className="space-y-1.5">
      <div className="flex items-center justify-between">
        <Label>{label}</Label>
        <button
          type="button"
          onClick={() => setNuevoOpen(true)}
          className="text-xs text-primary hover:underline"
        >
          + Nuevo origen
        </button>
      </div>
      <Combobox
        options={opts}
        value={value}
        onChange={onChange}
        placeholder="Sin origen"
        searchPlaceholder="Buscar…"
        allLabel="Sin origen"
      />
      {nuevoOpen && (
        <NuevoOrigenDialog
          onClose={() => setNuevoOpen(false)}
          onCreated={(e) => {
            qc.invalidateQueries({ queryKey: ['empresas'] });
            onChange(e.id);
            setNuevoOpen(false);
          }}
        />
      )}
    </div>
  );
}

function NuevoOrigenDialog({
  onClose,
  onCreated,
}: {
  onClose: () => void;
  onCreated: (e: Empresa) => void;
}) {
  const [nombre, setNombre] = useState('');
  const [cuit, setCuit] = useState('');

  const m = useMutation({
    mutationFn: () =>
      empresasService.create({
        nombre: nombre.trim(),
        cuit: cuit.trim() || undefined,
      }),
    onSuccess: (e) => {
      toast.success('Empresa creada');
      onCreated(e);
    },
    onError: (e) =>
      toast.error(
        (e as { response?: { data?: { message?: string } } }).response?.data?.message ??
          'No se pudo crear',
      ),
  });

  return (
    <Dialog open onOpenChange={(v) => !v && onClose()}>
      <DialogContent className="max-w-md">
        <DialogHeader>
          <DialogTitle>Nueva empresa</DialogTitle>
          <DialogDescription>
            Se usa en todo el sistema: para empleados, como origen de ingresos y de cheques.
            Ej. Cardi SAS, Picardi, Marcelo, Grupo Fonte.
          </DialogDescription>
        </DialogHeader>
        <form
          onSubmit={(e) => {
            e.preventDefault();
            if (!nombre.trim()) return toast.error('El nombre es obligatorio');
            m.mutate();
          }}
          className="space-y-3"
        >
          <div className="space-y-1.5">
            <Label>Nombre *</Label>
            <Input value={nombre} onChange={(e) => setNombre(e.target.value)} required autoFocus />
          </div>
          <div className="space-y-1.5">
            <Label>CUIT (opcional)</Label>
            <Input value={cuit} onChange={(e) => setCuit(e.target.value)} />
          </div>
          <DialogFooter>
            <Button variant="outline" type="button" onClick={onClose}>
              Cancelar
            </Button>
            <Button type="submit" disabled={m.isPending}>
              {m.isPending ? <Loader2 className="h-4 w-4 animate-spin" /> : 'Crear empresa'}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
