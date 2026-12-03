import { useMemo, useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { toast } from 'sonner';
import { Loader2, Plus, RotateCcw, Trash2 } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Select } from '@/components/ui/select';
import { Badge } from '@/components/ui/badge';
import { Combobox, type ComboboxOption } from '@/components/ui/combobox';
import { MoneyInput } from '@/components/ui/money-input';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table';
import { obrasService, type Obra } from '@/services/obrasService';
import { clientesService, type Cliente } from '@/services/clientesService';
import { formatearMonto } from '@/lib/formatters';
import { usePagination } from '@/lib/usePagination';
import { Pagination } from '@/components/ui/pagination';

const estadoVariante: Record<Obra['estado'], 'default' | 'success' | 'warning' | 'muted'> = {
  ACTIVA: 'success',
  EN_LICITACION: 'warning',
  PAUSADA: 'muted',
  TERMINADA: 'muted',
};

const estadoLabel: Record<Obra['estado'], string> = {
  ACTIVA: 'Activa',
  EN_LICITACION: 'En licitación',
  PAUSADA: 'Pausada',
  TERMINADA: 'Terminada',
};

const tipoLabel: Record<Obra['tipo'], string> = {
  OBRA: 'Obra',
  UNIDAD_NEGOCIO: 'Unidad de negocio',
  GENERAL: 'General',
};

type Vista = 'activas' | 'inactivas';

export function ObrasPage() {
  const [q, setQ] = useState('');
  const [vista, setVista] = useState<Vista>('activas');
  const [open, setOpen] = useState(false);
  const [editando, setEditando] = useState<Obra | null>(null);
  const qc = useQueryClient();

  const { data: obrasRaw = [], isLoading } = useQuery({
    queryKey: ['obras', { q, vista }],
    queryFn: () =>
      obrasService.list({
        q: q || undefined,
        activo: vista === 'activas',
      }),
  });
  const { paginados: obras, total, page, pageSize, setPage, setPageSize } =
    usePagination(obrasRaw, 25);

  const desactivarMut = useMutation({
    mutationFn: (id: string) => obrasService.desactivar(id),
    onSuccess: () => {
      toast.success('Obra inactivada');
      qc.invalidateQueries({ queryKey: ['obras'] });
    },
    onError: (e) =>
      toast.error(
        (e as { response?: { data?: { message?: string } } }).response?.data?.message ??
          'No se pudo inactivar',
      ),
  });
  const activarMut = useMutation({
    mutationFn: (id: string) => obrasService.activar(id),
    onSuccess: () => {
      toast.success('Obra reactivada');
      qc.invalidateQueries({ queryKey: ['obras'] });
    },
    onError: (e) =>
      toast.error(
        (e as { response?: { data?: { message?: string } } }).response?.data?.message ??
          'No se pudo reactivar',
      ),
  });

  return (
    <div className="space-y-4">
      <div className="flex items-center justify-between gap-3 flex-wrap">
        <div>
          <h1 className="text-2xl font-bold tracking-tight">Obras</h1>
          <p className="text-sm text-muted">Obras, unidades de negocio y proyectos por cliente.</p>
        </div>
        <Button
          onClick={() => {
            setEditando(null);
            setOpen(true);
          }}
        >
          <Plus className="h-4 w-4 mr-1" />
          Nueva obra
        </Button>
      </div>

      <div className="flex items-center gap-3 flex-wrap">
        <div className="flex items-center gap-1 bg-muted/10 rounded-md p-0.5">
          <button
            type="button"
            onClick={() => setVista('activas')}
            className={`px-3 py-1 rounded text-xs font-medium transition-colors ${
              vista === 'activas' ? 'bg-card text-foreground shadow-sm' : 'text-muted hover:text-foreground'
            }`}
          >
            Activas
          </button>
          <button
            type="button"
            onClick={() => setVista('inactivas')}
            className={`px-3 py-1 rounded text-xs font-medium transition-colors ${
              vista === 'inactivas' ? 'bg-card text-foreground shadow-sm' : 'text-muted hover:text-foreground'
            }`}
          >
            Inactivas
          </button>
        </div>
        <Input
          placeholder="Buscar por nombre…"
          value={q}
          onChange={(e) => setQ(e.target.value)}
          className="max-w-sm"
        />
      </div>

      <div className="rounded-lg border border-border bg-card">
        <Pagination
          total={total}
          page={page}
          pageSize={pageSize}
          onPageChange={setPage}
          onPageSizeChange={setPageSize}
          className="border-b border-border"
        />
        <Table>
          <TableHeader>
            <TableRow>
              <TableHead>Nombre</TableHead>
              <TableHead>Cliente</TableHead>
              <TableHead>Tipo</TableHead>
              <TableHead>Estado</TableHead>
              <TableHead className="text-right">Contratado</TableHead>
              <TableHead>Ubicación</TableHead>
              <TableHead></TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {isLoading && (
              <TableRow>
                <TableCell colSpan={7} className="text-center text-muted py-8">
                  <Loader2 className="inline h-4 w-4 animate-spin mr-2" />
                  Cargando…
                </TableCell>
              </TableRow>
            )}
            {!isLoading && obras.length === 0 && (
              <TableRow>
                <TableCell colSpan={7} className="text-center text-muted py-8">
                  {vista === 'inactivas' ? 'No hay obras inactivas.' : 'Sin obras.'}
                </TableCell>
              </TableRow>
            )}
            {obras.map((o) => (
              <TableRow key={o.id}>
                <TableCell className="font-medium">{o.nombre}</TableCell>
                <TableCell className="text-xs">
                  {o.cliente ? (
                    <span className="inline-block px-2 py-0.5 rounded bg-primary/10 text-primary font-medium">
                      {o.cliente.nombre}
                    </span>
                  ) : (
                    <span className="text-muted">—</span>
                  )}
                </TableCell>
                <TableCell>
                  <Badge variant="muted">{tipoLabel[o.tipo]}</Badge>
                </TableCell>
                <TableCell>
                  <Badge variant={estadoVariante[o.estado]}>{estadoLabel[o.estado]}</Badge>
                </TableCell>
                <TableCell className="num text-right">
                  {o.montoContratado && o.monedaContrato
                    ? formatearMonto(o.montoContratado, o.monedaContrato)
                    : '—'}
                </TableCell>
                <TableCell className="text-muted">{o.ubicacion ?? '—'}</TableCell>
                <TableCell>
                  <div className="flex gap-1 justify-end">
                    {o.activo ? (
                      <>
                        <Button
                          variant="outline"
                          size="sm"
                          onClick={() => {
                            setEditando(o);
                            setOpen(true);
                          }}
                        >
                          Editar
                        </Button>
                        <Button
                          variant="ghost"
                          size="icon"
                          title="Inactivar obra"
                          onClick={() => {
                            if (
                              confirm(
                                `¿Inactivar "${o.nombre}"? Queda oculta en los selectores pero no se pierde el historial — podés reactivarla en la solapa "Inactivas".`,
                              )
                            )
                              desactivarMut.mutate(o.id);
                          }}
                        >
                          <Trash2 className="h-4 w-4" />
                        </Button>
                      </>
                    ) : (
                      <Button
                        variant="outline"
                        size="sm"
                        onClick={() => activarMut.mutate(o.id)}
                        disabled={activarMut.isPending}
                      >
                        <RotateCcw className="h-3.5 w-3.5 mr-1" />
                        Reactivar
                      </Button>
                    )}
                  </div>
                </TableCell>
              </TableRow>
            ))}
          </TableBody>
        </Table>
        {total > pageSize && (
          <Pagination
            total={total}
            page={page}
            pageSize={pageSize}
            onPageChange={setPage}
            onPageSizeChange={setPageSize}
            className="border-t border-border"
          />
        )}
      </div>

      {open && (
        <ObraDialog
          obra={editando ?? undefined}
          onClose={() => setOpen(false)}
          onSaved={() => {
            qc.invalidateQueries({ queryKey: ['obras'] });
            setOpen(false);
          }}
        />
      )}
    </div>
  );
}

function ObraDialog({
  obra,
  onClose,
  onSaved,
}: {
  obra?: Obra;
  onClose: () => void;
  onSaved: () => void;
}) {
  const qc = useQueryClient();
  const [nombre, setNombre] = useState(obra?.nombre ?? '');
  const [tipo, setTipo] = useState<Obra['tipo']>(obra?.tipo ?? 'OBRA');
  const [estado, setEstado] = useState<Obra['estado']>(obra?.estado ?? 'ACTIVA');
  const [activo, setActivo] = useState<boolean>(obra?.activo ?? true);
  const [ubicacion, setUbicacion] = useState(obra?.ubicacion ?? '');
  const [montoContratado, setMontoContratado] = useState(
    obra?.montoContratado ? String(Math.trunc(Number(obra.montoContratado))) : '',
  );
  const [monedaContrato, setMonedaContrato] = useState<'ARS' | 'USD'>(
    (obra?.monedaContrato as 'ARS' | 'USD') ?? 'ARS',
  );
  const [clienteId, setClienteId] = useState<string>(obra?.clienteId ?? '');
  const [nuevoCliOpen, setNuevoCliOpen] = useState(false);

  const { data: clientes = [] } = useQuery({
    queryKey: ['clientes', { activo: true }],
    queryFn: () => clientesService.list({ activo: true }),
  });
  const clientesOpts = useMemo<ComboboxOption[]>(
    () => clientes.map((c) => ({ value: c.id, label: c.nombre })),
    [clientes],
  );

  const m = useMutation({
    mutationFn: async () => {
      const payload = {
        nombre: nombre.trim(),
        tipo,
        estado,
        ubicacion: ubicacion.trim() || undefined,
        montoContratado: montoContratado ? Number(montoContratado) : undefined,
        monedaContrato: montoContratado ? monedaContrato : undefined,
        clienteId: clienteId || null,
      };
      const guardada = obra
        ? await obrasService.update(obra.id, payload)
        : await obrasService.create(payload);
      // Si editamos y el toggle de activo cambió respecto al original, llamar
      // al endpoint correspondiente (los endpoints /activar y /desactivar
      // además de cambiar el flag dejan registro en auditoría).
      if (obra && obra.activo !== activo) {
        return activo
          ? await obrasService.activar(guardada.id)
          : await obrasService.desactivar(guardada.id);
      }
      return guardada;
    },
    onSuccess: () => {
      toast.success(obra ? 'Obra actualizada' : 'Obra creada');
      onSaved();
    },
    onError: (err) => {
      const msg =
        (err as { response?: { data?: { message?: string } } })?.response?.data?.message ??
        'No se pudo guardar la obra';
      toast.error(msg);
    },
  });

  return (
    <Dialog open onOpenChange={(v) => !v && onClose()}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>{obra ? `Editar "${obra.nombre}"` : 'Nueva obra'}</DialogTitle>
          <DialogDescription>
            {obra
              ? 'Editá los datos, incluido el cliente al que pertenece la obra.'
              : 'Cargá los datos básicos — se pueden editar después.'}
          </DialogDescription>
        </DialogHeader>
        <form
          onSubmit={(e) => {
            e.preventDefault();
            if (!nombre.trim()) return toast.error('El nombre es obligatorio');
            m.mutate();
          }}
          className="space-y-4"
        >
          <div className="space-y-2">
            <Label htmlFor="nombre">Nombre *</Label>
            <Input
              id="nombre"
              value={nombre}
              onChange={(e) => setNombre(e.target.value)}
              placeholder="Ej: General Paz"
              required
            />
          </div>
          <div className="space-y-2">
            <div className="flex items-center justify-between">
              <Label>Cliente</Label>
              <button
                type="button"
                onClick={() => setNuevoCliOpen(true)}
                className="text-xs text-primary hover:underline"
              >
                + Nuevo cliente
              </button>
            </div>
            <Combobox
              options={clientesOpts}
              value={clienteId}
              onChange={setClienteId}
              allLabel="Sin cliente"
              placeholder="Elegí cliente…"
              searchPlaceholder="Buscar cliente…"
              emptyText="Sin clientes. Creá uno con + Nuevo cliente."
            />
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div className="space-y-2">
              <Label>Tipo *</Label>
              <Select value={tipo} onChange={(e) => setTipo(e.target.value as Obra['tipo'])}>
                <option value="OBRA">Obra</option>
                <option value="UNIDAD_NEGOCIO">Unidad de negocio</option>
                <option value="GENERAL">General (gastos)</option>
              </Select>
            </div>
            <div className="space-y-2">
              <Label>Estado</Label>
              <Select
                value={estado}
                onChange={(e) => setEstado(e.target.value as Obra['estado'])}
              >
                <option value="ACTIVA">Activa</option>
                <option value="EN_LICITACION">En licitación</option>
                <option value="PAUSADA">Pausada</option>
                <option value="TERMINADA">Terminada</option>
              </Select>
            </div>
          </div>
          {obra && (
            <div className="flex items-start gap-3 rounded-md border border-border bg-muted/5 p-3">
              <input
                id="obra-activo"
                type="checkbox"
                checked={activo}
                onChange={(e) => setActivo(e.target.checked)}
                className="mt-0.5 h-4 w-4 accent-primary cursor-pointer"
              />
              <label htmlFor="obra-activo" className="flex-1 cursor-pointer select-none">
                <div className="text-sm font-medium">Obra activa</div>
                <div className="text-xs text-muted">
                  Si la desactivás, deja de aparecer en los selectores de nuevas cargas
                  (egresos, certificaciones, liquidaciones) y pasa a la solapa
                  &ldquo;Inactivas&rdquo;. El historial no se pierde y se puede reactivar.
                </div>
              </label>
            </div>
          )}
          <div className="space-y-2">
            <Label>Ubicación</Label>
            <Input value={ubicacion} onChange={(e) => setUbicacion(e.target.value)} />
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div className="space-y-2">
              <Label>Monto contratado</Label>
              <MoneyInput value={montoContratado} onChange={setMontoContratado} />
            </div>
            <div className="space-y-2">
              <Label>Moneda</Label>
              <Select
                value={monedaContrato}
                onChange={(e) => setMonedaContrato(e.target.value as 'ARS' | 'USD')}
              >
                <option value="ARS">ARS</option>
                <option value="USD">USD</option>
              </Select>
            </div>
          </div>
          <DialogFooter>
            <Button variant="outline" type="button" onClick={onClose}>
              Cancelar
            </Button>
            <Button type="submit" disabled={m.isPending}>
              {m.isPending ? (
                <Loader2 className="h-4 w-4 animate-spin" />
              ) : obra ? (
                'Guardar cambios'
              ) : (
                'Crear'
              )}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
      {nuevoCliOpen && (
        <NuevoClienteDialog
          onClose={() => setNuevoCliOpen(false)}
          onCreated={(c) => {
            setClienteId(c.id);
            qc.invalidateQueries({ queryKey: ['clientes'] });
            setNuevoCliOpen(false);
          }}
        />
      )}
    </Dialog>
  );
}

function NuevoClienteDialog({
  onClose,
  onCreated,
}: {
  onClose: () => void;
  onCreated: (c: Cliente) => void;
}) {
  const [nombre, setNombre] = useState('');
  const [cuitCuil, setCuitCuil] = useState('');
  const [contacto, setContacto] = useState('');

  const m = useMutation({
    mutationFn: () =>
      clientesService.create({
        nombre: nombre.trim(),
        cuitCuil: cuitCuil.trim() || undefined,
        contacto: contacto.trim() || undefined,
      }),
    onSuccess: (c) => {
      toast.success('Cliente creado');
      onCreated(c);
    },
    onError: (err) => {
      const msg =
        (err as { response?: { data?: { message?: string } } })?.response?.data?.message ??
        'No se pudo crear el cliente';
      toast.error(msg);
    },
  });

  return (
    <Dialog open onOpenChange={(v) => !v && onClose()}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>Nuevo cliente</DialogTitle>
          <DialogDescription>
            Al crear, queda seleccionado en la obra automáticamente.
          </DialogDescription>
        </DialogHeader>
        <form
          onSubmit={(e) => {
            e.preventDefault();
            if (!nombre.trim()) return toast.error('El nombre es obligatorio');
            m.mutate();
          }}
          className="space-y-4"
        >
          <div className="space-y-2">
            <Label>Nombre *</Label>
            <Input
              value={nombre}
              onChange={(e) => setNombre(e.target.value)}
              placeholder="Ej: Fonte"
              required
            />
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div className="space-y-2">
              <Label>CUIT / CUIL</Label>
              <Input value={cuitCuil} onChange={(e) => setCuitCuil(e.target.value)} />
            </div>
            <div className="space-y-2">
              <Label>Contacto</Label>
              <Input
                value={contacto}
                onChange={(e) => setContacto(e.target.value)}
                placeholder="Teléfono, email…"
              />
            </div>
          </div>
          <DialogFooter>
            <Button variant="outline" type="button" onClick={onClose}>
              Cancelar
            </Button>
            <Button type="submit" disabled={m.isPending}>
              {m.isPending ? <Loader2 className="h-4 w-4 animate-spin" /> : 'Crear'}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
