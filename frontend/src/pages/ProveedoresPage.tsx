import { useState } from 'react';
import { Link } from 'react-router-dom';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { toast } from 'sonner';
import { Loader2, Pencil, Plus, RotateCcw, Search, Trash2, Truck } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table';
import { Badge } from '@/components/ui/badge';
import { proveedoresService, type ProveedorLista } from '@/services/proveedoresService';
import { beneficiariosService } from '@/services/beneficiariosService';
import { formatearFecha, formatearMonto } from '@/lib/formatters';

/**
 * Lista de proveedores con saldo calculado al vuelo.
 * Click en una fila → detalle con cuenta corriente, pagos y resúmenes.
 */
export function ProveedoresPage() {
  const [q, setQ] = useState('');
  const [dialog, setDialog] = useState<{ open: boolean; proveedor?: ProveedorLista }>({
    open: false,
  });
  const qc = useQueryClient();

  const { data: proveedores = [], isLoading } = useQuery({
    queryKey: ['proveedores', { q }],
    queryFn: () => proveedoresService.list({ q: q.trim() || undefined }),
  });

  const eliminarMut = useMutation({
    mutationFn: (id: string) => beneficiariosService.desactivar(id),
    onSuccess: () => {
      toast.success('Proveedor eliminado');
      qc.invalidateQueries({ queryKey: ['proveedores'] });
      qc.invalidateQueries({ queryKey: ['beneficiarios'] });
    },
    onError: (e) =>
      toast.error(
        (e as { response?: { data?: { message?: string } } }).response?.data?.message ??
          'No se pudo eliminar',
      ),
  });
  const reactivarMut = useMutation({
    mutationFn: (id: string) => beneficiariosService.update(id, { activo: true }),
    onSuccess: () => {
      toast.success('Proveedor reactivado');
      qc.invalidateQueries({ queryKey: ['proveedores'] });
      qc.invalidateQueries({ queryKey: ['beneficiarios'] });
    },
    onError: (e) =>
      toast.error(
        (e as { response?: { data?: { message?: string } } }).response?.data?.message ??
          'No se pudo reactivar',
      ),
  });

  return (
    <div className="space-y-4">
      <div className="flex items-center justify-between flex-wrap gap-2">
        <div>
          <h1 className="text-2xl font-bold tracking-tight flex items-center gap-2">
            <Truck className="h-6 w-6" /> Proveedores
          </h1>
          <p className="text-sm text-muted">
            Cuenta corriente por proveedor. Saldo = último resumen cargado − pagos posteriores.
          </p>
        </div>
        <Button onClick={() => setDialog({ open: true })}>
          <Plus className="h-4 w-4 mr-1" />
          Nuevo proveedor
        </Button>
      </div>

      <div className="relative">
        <Search className="h-4 w-4 absolute left-3 top-1/2 -translate-y-1/2 text-muted" />
        <Input
          value={q}
          onChange={(e) => setQ(e.target.value)}
          placeholder="Buscar por nombre o CUIT…"
          className="pl-10 max-w-sm"
        />
      </div>

      <div className="rounded-lg border border-border bg-card overflow-hidden">
        <Table>
          <TableHeader>
            <TableRow>
              <TableHead>Proveedor</TableHead>
              <TableHead>CUIT / CUIL</TableHead>
              <TableHead>Último resumen</TableHead>
              <TableHead className="text-right">Saldo actual</TableHead>
              <TableHead className="text-right">Pagos</TableHead>
              <TableHead></TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {isLoading && (
              <TableRow>
                <TableCell colSpan={6} className="text-center text-muted py-8">
                  <Loader2 className="inline h-4 w-4 animate-spin mr-2" />
                  Cargando…
                </TableCell>
              </TableRow>
            )}
            {!isLoading && proveedores.length === 0 && (
              <TableRow>
                <TableCell colSpan={6} className="text-center text-muted py-10 text-sm">
                  {q
                    ? 'Sin coincidencias.'
                    : 'Todavía no cargaste ningún proveedor. Usá "Nuevo proveedor" para empezar.'}
                </TableCell>
              </TableRow>
            )}
            {proveedores.map((p) => {
              const saldoNum = Number(p.saldoTotal);
              return (
                <TableRow key={p.id} className="hover:bg-muted/5">
                  <TableCell>
                    <Link to={`/proveedores/${p.id}`} className="font-medium hover:underline">
                      {p.nombre}
                    </Link>
                    {!p.activo && (
                      <Badge variant="muted" className="ml-2 text-[10px]">
                        INACTIVO
                      </Badge>
                    )}
                  </TableCell>
                  <TableCell className="text-xs font-mono">{p.cuitCuil ?? '—'}</TableCell>
                  <TableCell className="text-xs text-muted">
                    {p.ultimoResumenFecha ? (
                      <>
                        <span className="num">{formatearFecha(p.ultimoResumenFecha)}</span>
                        <span className="text-foreground/70 ml-2">
                          ({formatearMonto(p.ultimoResumenMonto ?? '0', 'ARS')})
                        </span>
                      </>
                    ) : (
                      <span className="italic">sin resumen cargado</span>
                    )}
                  </TableCell>
                  <TableCell
                    className={`text-right num font-semibold ${
                      saldoNum > 0.01
                        ? 'text-danger'
                        : saldoNum < -0.01
                          ? 'text-success'
                          : 'text-muted'
                    }`}
                    title={
                      !p.ultimoResumenFecha
                        ? 'Sin resumen: el saldo mostrado es solo los pagos hechos (negativo)'
                        : undefined
                    }
                  >
                    {formatearMonto(saldoNum, 'ARS')}
                  </TableCell>
                  <TableCell className="text-right text-xs text-muted">{p.cantidadPagos}</TableCell>
                  <TableCell>
                    <div className="flex items-center justify-end gap-1">
                      <Link to={`/proveedores/${p.id}`}>
                        <Button variant="outline" size="sm">
                          Ver detalle
                        </Button>
                      </Link>
                      <Button
                        variant="ghost"
                        size="icon"
                        title="Editar datos del proveedor"
                        onClick={() => setDialog({ open: true, proveedor: p })}
                      >
                        <Pencil className="h-4 w-4" />
                      </Button>
                      {p.activo ? (
                        <Button
                          variant="ghost"
                          size="icon"
                          title="Eliminar proveedor (queda oculto, se puede reactivar)"
                          disabled={eliminarMut.isPending}
                          onClick={() => {
                            if (
                              confirm(
                                `¿Eliminar "${p.nombre}"? Queda oculto en los selectores pero no se pierde el historial de pagos ni resúmenes. Lo podés reactivar después.`,
                              )
                            )
                              eliminarMut.mutate(p.id);
                          }}
                        >
                          <Trash2 className="h-4 w-4" />
                        </Button>
                      ) : (
                        <Button
                          variant="ghost"
                          size="icon"
                          title="Reactivar proveedor"
                          disabled={reactivarMut.isPending}
                          onClick={() => reactivarMut.mutate(p.id)}
                        >
                          <RotateCcw className="h-4 w-4" />
                        </Button>
                      )}
                    </div>
                  </TableCell>
                </TableRow>
              );
            })}
          </TableBody>
        </Table>
      </div>

      {dialog.open && (
        <ProveedorDialog
          proveedor={dialog.proveedor}
          onClose={() => setDialog({ open: false })}
        />
      )}
    </div>
  );
}

/**
 * Alta y edición de proveedor. Si recibe `proveedor`, carga los valores en
 * los inputs y hace PATCH; si no, crea un Beneficiario tipo PROVEEDOR nuevo.
 * Reunión Dani 3/12: desde el listado se puede editar y eliminar.
 */
function ProveedorDialog({
  proveedor,
  onClose,
}: {
  proveedor?: ProveedorLista;
  onClose: () => void;
}) {
  const qc = useQueryClient();
  const esEdicion = !!proveedor;
  const [nombre, setNombre] = useState(proveedor?.nombre ?? '');
  const [cuitCuil, setCuitCuil] = useState(proveedor?.cuitCuil ?? '');
  const [contacto, setContacto] = useState(proveedor?.contacto ?? '');
  // Rubro no lo trae el listado, se carga en blanco al editar (si se tipea
  // se persiste; si no, el valor existente se mantiene porque no se envía).
  const [rubro, setRubro] = useState('');
  const [condicionPago, setCondicionPago] = useState(proveedor?.condicionPago ?? '');

  const m = useMutation({
    mutationFn: () => {
      const payload = {
        nombre: nombre.trim(),
        cuitCuil: cuitCuil.trim() || undefined,
        contacto: contacto.trim() || undefined,
        rubro: rubro.trim() || undefined,
        condicionPago: condicionPago.trim() || undefined,
      };
      return esEdicion
        ? beneficiariosService.update(proveedor!.id, payload)
        : beneficiariosService.create({ tipo: 'PROVEEDOR', ...payload });
    },
    onSuccess: () => {
      toast.success(esEdicion ? 'Proveedor actualizado' : 'Proveedor creado');
      qc.invalidateQueries({ queryKey: ['proveedores'] });
      qc.invalidateQueries({ queryKey: ['beneficiarios'] });
      onClose();
    },
    onError: (e) =>
      toast.error(
        (e as { response?: { data?: { message?: string } } }).response?.data?.message ??
          (esEdicion ? 'No se pudo guardar' : 'No se pudo crear'),
      ),
  });

  return (
    <Dialog open onOpenChange={(v) => !v && onClose()}>
      <DialogContent className="max-w-lg">
        <DialogHeader>
          <DialogTitle>
            {esEdicion ? `Editar "${proveedor!.nombre}"` : 'Nuevo proveedor'}
          </DialogTitle>
          <DialogDescription>
            {esEdicion
              ? 'Modificá los datos del proveedor. El historial de pagos y resúmenes no se toca.'
              : 'Se crea como Beneficiario tipo PROVEEDOR. Después vas a poder cargar resúmenes de cuenta corriente y registrar pagos.'}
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
            <Label>Nombre / Razón social *</Label>
            <Input value={nombre} onChange={(e) => setNombre(e.target.value)} required autoFocus />
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div className="space-y-1.5">
              <Label>CUIT / CUIL</Label>
              <Input value={cuitCuil} onChange={(e) => setCuitCuil(e.target.value)} />
            </div>
            <div className="space-y-1.5">
              <Label>Rubro</Label>
              <Input value={rubro} onChange={(e) => setRubro(e.target.value)} placeholder="Materiales, Fletes…" />
            </div>
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div className="space-y-1.5">
              <Label>Contacto</Label>
              <Input value={contacto} onChange={(e) => setContacto(e.target.value)} placeholder="Teléfono / email" />
            </div>
            <div className="space-y-1.5">
              <Label>Condición de pago</Label>
              <Input
                value={condicionPago}
                onChange={(e) => setCondicionPago(e.target.value)}
                placeholder="Contado, 30 días…"
              />
            </div>
          </div>
          <DialogFooter>
            <Button variant="outline" type="button" onClick={onClose}>
              Cancelar
            </Button>
            <Button type="submit" disabled={m.isPending}>
              {m.isPending ? (
                <Loader2 className="h-4 w-4 animate-spin" />
              ) : esEdicion ? (
                'Guardar cambios'
              ) : (
                'Crear proveedor'
              )}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
