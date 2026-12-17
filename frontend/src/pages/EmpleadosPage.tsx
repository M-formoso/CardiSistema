import { useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useNavigate } from 'react-router-dom';
import { toast } from 'sonner';
import { Loader2, Plus, Printer, Pencil, UserX, Tags, TrendingUp, ChevronRight, Search } from 'lucide-react';
import { MenuAcciones, Iniciales } from '@/components/ui/menu-acciones';
import { CasillaSeleccion } from '@/pages/billetera/seleccion';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { MoneyInput } from '@/components/ui/money-input';
import { Label } from '@/components/ui/label';
import { Select } from '@/components/ui/select';
import { Badge } from '@/components/ui/badge';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table';
import {
  empleadosService,
  type Empleado,
  type SituacionFiscal,
} from '@/services/empleadosService';
import { empresasService } from '@/services/empresasService';
import { categoriasEmpleadosService } from '@/services/categoriasEmpleadosService';
import { obrasService } from '@/services/obrasService';
import { formatearMonto } from '@/lib/formatters';
import { usePagination } from '@/lib/usePagination';
import { Pagination } from '@/components/ui/pagination';
import { GestionCategoriasDialog } from '@/pages/empleados/GestionCategoriasDialog';
import { GestionEmpresasDialog } from '@/pages/empleados/GestionEmpresasDialog';
import { ActualizarJornalDialog } from '@/pages/empleados/ActualizarJornalDialog';
import { hoyContable } from '@cardi/shared';

export function EmpleadosPage() {
  const qc = useQueryClient();
  const nav = useNavigate();
  const [open, setOpen] = useState(false);
  const [editando, setEditando] = useState<Empleado | null>(null);
  const [gestionCategorias, setGestionCategorias] = useState(false);

  // Filtros
  const [q, setQ] = useState('');
  const [filtroEmpresa, setFiltroEmpresa] = useState('');
  const [filtroCategoria, setFiltroCategoria] = useState('');
  const [filtroObra, setFiltroObra] = useState('');
  const [filtroSituacion, setFiltroSituacion] = useState<SituacionFiscal | ''>('');

  // Selección múltiple para imprimir nómina — reunión Dani 2/12
  const [seleccionados, setSeleccionados] = useState<Set<string>>(new Set());
  const toggleSeleccionado = (id: string) => {
    setSeleccionados((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  };

  const imprimirNomina = async (ids?: string[]) => {
    try {
      const blob = await empleadosService.pdfNominaBlob(ids);
      const url = URL.createObjectURL(blob);
      window.open(url, '_blank');
      setTimeout(() => URL.revokeObjectURL(url), 30_000);
    } catch {
      toast.error('No se pudo generar el PDF');
    }
  };

  const { data: empresas = [] } = useQuery({
    queryKey: ['empresas', { activo: true }],
    queryFn: () => empresasService.list({ activo: true }),
  });
  const { data: categorias = [] } = useQuery({
    queryKey: ['categorias-empleados', { activo: true }],
    queryFn: () => categoriasEmpleadosService.list({ activo: true }),
  });
  const { data: obras = [] } = useQuery({
    queryKey: ['obras', { activo: true }],
    queryFn: () => obrasService.list({ activo: true }),
  });

  const { data: listRaw = [], isLoading } = useQuery({
    queryKey: [
      'empleados',
      { q, filtroEmpresa, filtroCategoria, filtroObra, filtroSituacion },
    ],
    queryFn: () =>
      empleadosService.list({
        activo: true,
        q: q || undefined,
        empresaId: filtroEmpresa || undefined,
        categoriaId: filtroCategoria || undefined,
        obraId: filtroObra || undefined,
        situacionFiscal: filtroSituacion || undefined,
      }),
  });
  const { paginados: list, total, page, pageSize, setPage, setPageSize } =
    usePagination(listRaw, 25);

  const desactivarMut = useMutation({
    mutationFn: (id: string) => empleadosService.desactivar(id),
    onSuccess: () => {
      toast.success('Empleado desactivado');
      qc.invalidateQueries({ queryKey: ['empleados'] });
    },
  });

  return (
    <div className="space-y-4">
      <div className="flex items-center justify-between flex-wrap gap-2">
        <div>
          <h1 className="text-2xl font-bold tracking-tight">Empleados</h1>
          <p className="text-sm text-muted">
            Nómina única: empleados y contratistas (una misma persona puede ser ambos).
          </p>
        </div>
        <div className="flex gap-2 flex-wrap">
          {seleccionados.size > 0 ? (
            <Button
              variant="outline"
              onClick={() => imprimirNomina([...seleccionados])}
              title={`Imprimir PDF con los ${seleccionados.size} seleccionados`}
            >
              <Printer className="h-4 w-4 mr-1" />
              Imprimir {seleccionados.size} seleccionado{seleccionados.size === 1 ? '' : 's'}
            </Button>
          ) : (
            <Button
              variant="outline"
              onClick={() => imprimirNomina()}
              title="Imprimir nómina completa (todos los empleados activos)"
            >
              <Printer className="h-4 w-4 mr-1" />
              Imprimir nómina
            </Button>
          )}
          <Button variant="outline" onClick={() => setGestionCategorias(true)}>
            <Tags className="h-4 w-4 mr-1" />
            Categorías
          </Button>
          <Button onClick={() => { setEditando(null); setOpen(true); }}>
            <Plus className="h-4 w-4 mr-1" />
            Nuevo empleado
          </Button>
        </div>
      </div>

      <div className="grid grid-cols-2 md:grid-cols-5 gap-2">
        <div className="relative col-span-2 md:col-span-1">
          <Search className="h-4 w-4 absolute left-2.5 top-1/2 -translate-y-1/2 text-muted" />
          <Input
            placeholder="Buscar nombre o CUIT…"
            value={q}
            onChange={(e) => setQ(e.target.value)}
            className="pl-8"
          />
        </div>
        <Select value={filtroEmpresa} onChange={(e) => setFiltroEmpresa(e.target.value)}>
          <option value="">Todas las empresas</option>
          {empresas.map((e) => (
            <option key={e.id} value={e.id}>{e.nombre}</option>
          ))}
        </Select>
        <Select value={filtroCategoria} onChange={(e) => setFiltroCategoria(e.target.value)}>
          <option value="">Todas las categorías</option>
          {categorias.map((c) => (
            <option key={c.id} value={c.id}>{c.nombre}</option>
          ))}
        </Select>
        <Select value={filtroObra} onChange={(e) => setFiltroObra(e.target.value)}>
          <option value="">Todas las obras</option>
          {obras.map((o) => (
            <option key={o.id} value={o.id}>{o.nombre}</option>
          ))}
        </Select>
        <Select
          value={filtroSituacion}
          onChange={(e) => setFiltroSituacion(e.target.value as SituacionFiscal | '')}
        >
          <option value="">Declarado y no declarado</option>
          <option value="BLANCO">Declarado</option>
          <option value="NEGRO">No declarado</option>
        </Select>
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
              <TableHead className="w-10 group">
                <CasillaSeleccion
                  marcada={list.length > 0 && list.every((e) => seleccionados.has(e.id))}
                  parcial={list.some((e) => seleccionados.has(e.id)) && !(list.length > 0 && list.every((e) => seleccionados.has(e.id)))}
                  visible={seleccionados.size > 0}
                  etiqueta="Seleccionar todos los visibles para imprimir"
                  onClick={() => {
                    const marcar = !(list.length > 0 && list.every((e) => seleccionados.has(e.id)));
                    setSeleccionados((prev) => {
                      const next = new Set(prev);
                      list.forEach((emp) => (marcar ? next.add(emp.id) : next.delete(emp.id)));
                      return next;
                    });
                  }}
                />
              </TableHead>
              <TableHead>Nombre</TableHead>
              <TableHead className="hidden md:table-cell">Categoría</TableHead>
              <TableHead className="hidden lg:table-cell">Empresa</TableHead>
              <TableHead className="hidden md:table-cell">Obra actual</TableHead>
              <TableHead className="text-right">Jornal</TableHead>
              <TableHead className="hidden sm:table-cell">Situación</TableHead>
              <TableHead className="w-16"></TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {isLoading && (
              <TableRow>
                <TableCell colSpan={8} className="text-center text-muted py-8">
                  <Loader2 className="inline h-4 w-4 animate-spin mr-2" />
                  Cargando…
                </TableCell>
              </TableRow>
            )}
            {!isLoading && list.length === 0 && (
              <TableRow>
                <TableCell colSpan={8} className="text-center text-muted py-8">
                  Sin empleados con esos filtros.
                </TableCell>
              </TableRow>
            )}
            {list.map((emp) => {
              const obraActual = obras.find((o) => o.id === emp.legajo?.obraActualId);
              const marcado = seleccionados.has(emp.id);
              return (
                <TableRow
                  key={emp.id}
                  className={`group cursor-pointer transition-colors ${marcado ? 'bg-primary/[0.07]' : 'hover:bg-muted/5'}`}
                  onClick={() => nav(`/empleados/${emp.id}`)}
                >
                  <TableCell>
                    <CasillaSeleccion
                      marcada={marcado}
                      visible={seleccionados.size > 0}
                      etiqueta={`Seleccionar ${emp.nombre} para imprimir`}
                      onClick={() => toggleSeleccionado(emp.id)}
                    />
                  </TableCell>
                  <TableCell>
                    <div className="flex items-center gap-3 min-w-0">
                      <Iniciales nombre={emp.nombre} />
                      <div className="min-w-0">
                        <div className="font-medium truncate group-hover:text-primary transition-colors">
                          {emp.nombre}
                        </div>
                        <div className="text-xs text-muted truncate">
                          {emp.legajo?.dni ?? emp.cuitCuil ?? 'Sin DNI'}
                          {/* En pantallas chicas la categoría y la obra no tienen
                              columna propia: van debajo del nombre. */}
                          <span className="md:hidden">
                            {emp.legajo?.categoria?.nombre ? ` · ${emp.legajo.categoria.nombre}` : ''}
                            {obraActual ? ` · ${obraActual.nombre}` : ''}
                          </span>
                        </div>
                      </div>
                    </div>
                  </TableCell>
                  <TableCell className="text-sm hidden md:table-cell">
                    {emp.legajo?.categoria?.nombre ?? <span className="text-muted">Sin categoría</span>}
                  </TableCell>
                  <TableCell className="text-sm hidden lg:table-cell">
                    {emp.legajo?.empresa?.nombre ?? <span className="text-muted">—</span>}
                  </TableCell>
                  <TableCell className="text-sm hidden md:table-cell">
                    {obraActual ? (
                      <span className="inline-block max-w-[180px] truncate rounded bg-primary/10 px-2 py-0.5 text-xs font-medium text-primary">
                        {obraActual.nombre}
                      </span>
                    ) : (
                      <span className="text-muted">—</span>
                    )}
                  </TableCell>
                  <TableCell className="num text-right whitespace-nowrap">
                    {emp.legajo?.jornal ? (
                      formatearMonto(emp.legajo.jornal, 'ARS')
                    ) : (
                      <span className="text-warning text-xs">Sin jornal</span>
                    )}
                  </TableCell>
                  <TableCell className="hidden sm:table-cell">
                    <Badge variant={emp.legajo?.situacionFiscal === 'BLANCO' ? 'success' : 'muted'}>
                      {emp.legajo?.situacionFiscal === 'BLANCO' ? 'Declarado' : 'No declarado'}
                    </Badge>
                  </TableCell>
                  <TableCell className="text-right">
                    <div className="flex items-center justify-end gap-0.5">
                      <MenuAcciones
                        etiqueta={`Acciones de ${emp.nombre}`}
                        acciones={[
                          {
                            label: 'Editar datos',
                            icon: Pencil,
                            onClick: () => {
                              setEditando(emp);
                              setOpen(true);
                            },
                          },
                          {
                            label: 'Desactivar',
                            icon: UserX,
                            peligro: true,
                            onClick: () => {
                              if (confirm(`¿Desactivar a ${emp.nombre}?`)) desactivarMut.mutate(emp.id);
                            },
                          },
                        ]}
                      />
                      <ChevronRight className="h-4 w-4 text-muted opacity-0 group-hover:opacity-100 transition-opacity hidden sm:block" />
                    </div>
                  </TableCell>
                </TableRow>
              );
            })}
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
        <EmpleadoDialog
          empleado={editando ?? undefined}
          empresas={empresas}
          categorias={categorias}
          obras={obras}
          onClose={() => setOpen(false)}
          onSaved={() => {
            qc.invalidateQueries({ queryKey: ['empleados'] });
            setOpen(false);
          }}
        />
      )}

      {gestionCategorias && (
        <GestionCategoriasDialog onClose={() => setGestionCategorias(false)} />
      )}
    </div>
  );
}

// ========== Dialog alta/edición de empleado ==========

function EmpleadoDialog({
  empleado,
  empresas,
  categorias,
  obras,
  onClose,
  onSaved,
}: {
  empleado?: Empleado;
  empresas: Array<{ id: string; nombre: string }>;
  categorias: Array<{ id: string; nombre: string; jornal?: string | null }>;
  obras: Array<{ id: string; nombre: string }>;
  onClose: () => void;
  onSaved: () => void;
}) {
  const qc = useQueryClient();
  const [gestionCategoriasOpen, setGestionCategoriasOpen] = useState(false);
  const [gestionEmpresasOpen, setGestionEmpresasOpen] = useState(false);
  const [jornalDialogOpen, setJornalDialogOpen] = useState(false);
  const [nombre, setNombre] = useState(empleado?.nombre ?? '');
  const [dni, setDni] = useState(empleado?.legajo?.dni ?? '');
  const [cuitCuil, setCuitCuil] = useState(empleado?.cuitCuil ?? '');
  const [empresaId, setEmpresaId] = useState(empleado?.legajo?.empresaId ?? '');
  const [categoriaId, setCategoriaId] = useState(empleado?.legajo?.categoriaId ?? '');
  const [situacion, setSituacion] = useState<SituacionFiscal>(
    empleado?.legajo?.situacionFiscal ?? 'NEGRO',
  );
  const [fechaIngreso, setFechaIngreso] = useState(
    empleado?.legajo?.fechaIngreso?.slice(0, 10) ?? hoyContable(),
  );
  const [jornal, setJornal] = useState(empleado?.legajo?.jornal ?? '');
  const [obraActualId, setObraActualId] = useState(empleado?.legajo?.obraActualId ?? '');
  const [contacto, setContacto] = useState(empleado?.contacto ?? '');
  const [observaciones, setObservaciones] = useState(
    empleado?.observaciones ?? empleado?.legajo?.observaciones ?? '',
  );
  // Hora extra = jornal/8 (sugerencia debajo del input de jornal). El valor
  // real y el override manual se editan en la ficha (link "Jornal y hora
  // extra" arriba del modal, y "Jornales y actualizaciones" en la ficha).
  const horaExtraDerivada = jornal ? Number(jornal) / 8 : null;

  const catSel = categorias.find((c) => c.id === categoriaId);

  const m = useMutation({
    mutationFn: () =>
      empleado
        ? empleadosService.update(empleado.id, {
            nombre: nombre.trim(),
            dni: dni.trim() || null,
            cuitCuil: cuitCuil.trim() || null,
            empresaId: empresaId || null,
            categoriaId: categoriaId || null,
            situacionFiscal: situacion,
            fechaIngreso,
            obraActualId: obraActualId || null,
            contacto: contacto.trim() || null,
            observaciones: observaciones.trim() || null,
          })
        : empleadosService.create({
            nombre: nombre.trim(),
            dni: dni.trim() || undefined,
            cuitCuil: cuitCuil.trim() || undefined,
            empresaId: empresaId || undefined,
            categoriaId: categoriaId || undefined,
            situacionFiscal: situacion,
            fechaIngreso,
            jornal: jornal ? Number(jornal) : undefined,
            obraActualId: obraActualId || undefined,
            contacto: contacto.trim() || undefined,
            observaciones: observaciones.trim() || undefined,
          }),
    onSuccess: () => {
      toast.success(empleado ? 'Empleado actualizado' : 'Empleado creado');
      onSaved();
    },
    onError: (e) =>
      toast.error(
        (e as { response?: { data?: { message?: string } } }).response?.data?.message ??
          'No se pudo guardar',
      ),
  });

  return (
    <Dialog open onOpenChange={(v) => !v && onClose()}>
      <DialogContent className="max-w-2xl">
        <DialogHeader>
          <DialogTitle>{empleado ? 'Editar' : 'Nuevo'} empleado</DialogTitle>
          {empleado && (
            <DialogDescription>
              Datos del legajo. El jornal y la hora extra se editan desde la
              ficha completa.
            </DialogDescription>
          )}
        </DialogHeader>
        {empleado && (
          <button
            type="button"
            onClick={() => setJornalDialogOpen(true)}
            className="flex items-center justify-between w-full rounded-md border border-primary/40 bg-primary/5 px-3 py-2 text-left hover:bg-primary/10 transition-colors"
          >
            <div>
              <div className="text-sm font-medium">
                Jornal y hora extra ·{' '}
                {empleado.legajo?.jornal
                  ? formatearMonto(empleado.legajo.jornal, 'ARS')
                  : 'sin jornal'}
              </div>
              <div className="text-[11px] text-muted">
                Abre el historial y permite setear hora extra manual.
              </div>
            </div>
            <TrendingUp className="h-4 w-4 text-primary shrink-0" />
          </button>
        )}
        <form
          onSubmit={(e) => {
            e.preventDefault();
            if (!nombre.trim()) return toast.error('El nombre es obligatorio');
            m.mutate();
          }}
          className="space-y-4"
        >
          <div className="grid grid-cols-2 gap-3">
            <div className="space-y-2 col-span-2">
              <Label>Nombre y apellido *</Label>
              <Input value={nombre} onChange={(e) => setNombre(e.target.value)} required />
            </div>
            <div className="space-y-2">
              <Label>DNI</Label>
              <Input value={dni} onChange={(e) => setDni(e.target.value)} />
            </div>
            <div className="space-y-2">
              <Label>CUIT / CUIL</Label>
              <Input value={cuitCuil} onChange={(e) => setCuitCuil(e.target.value)} />
            </div>
            <div className="space-y-2">
              <div className="flex items-center justify-between">
                <Label>Empresa</Label>
                <button
                  type="button"
                  onClick={() => setGestionEmpresasOpen(true)}
                  className="text-xs text-primary hover:underline"
                >
                  + Nueva / gestionar
                </button>
              </div>
              <Select value={empresaId} onChange={(e) => setEmpresaId(e.target.value)}>
                <option value="">— sin asignar —</option>
                {empresas.map((em) => (
                  <option key={em.id} value={em.id}>{em.nombre}</option>
                ))}
              </Select>
            </div>
            <div className="space-y-2">
              <div className="flex items-center justify-between">
                <Label>Categoría</Label>
                <button
                  type="button"
                  onClick={() => setGestionCategoriasOpen(true)}
                  className="text-xs text-primary hover:underline"
                >
                  + Nueva / gestionar
                </button>
              </div>
              <Select
                value={categoriaId}
                onChange={(e) => {
                  const nuevaCatId = e.target.value;
                  setCategoriaId(nuevaCatId);
                  const c = categorias.find((x) => x.id === nuevaCatId);
                  // En alta: autocargar jornal si no hay valor propio
                  if (!empleado) {
                    if (c?.jornal && !jornal) setJornal(c.jornal);
                    return;
                  }
                  // En edit: si el jornal del empleado difiere del de la categoría,
                  // ofrecer actualizarlo automáticamente (crea entrada en historial).
                  if (c?.jornal && Number(c.jornal) !== Number(empleado.legajo?.jornal ?? 0)) {
                    const ok = confirm(
                      `Esta categoría tiene jornal de $${c.jornal}. ¿Actualizar el jornal del empleado a ese valor? (Queda en el historial.)`,
                    );
                    if (ok) {
                      empleadosService
                        .actualizarJornal(empleado.id, {
                          jornal: Number(c.jornal),
                          motivo: `Cambio de categoría a "${c.nombre}"`,
                        })
                        .then(() => {
                          toast.success(`Jornal del empleado actualizado a ${formatearMonto(c.jornal!, 'ARS')}`);
                          qc.invalidateQueries({ queryKey: ['empleados'] });
                          qc.invalidateQueries({ queryKey: ['empleado', empleado.id] });
                          qc.invalidateQueries({
                            queryKey: ['empleado-jornales', empleado.id],
                          });
                        })
                        .catch((err) =>
                          toast.error(
                            (err as { response?: { data?: { message?: string } } }).response
                              ?.data?.message ?? 'No se pudo actualizar el jornal',
                          ),
                        );
                    }
                  }
                }}
              >
                <option value="">— sin asignar —</option>
                {categorias.map((c) => (
                  <option key={c.id} value={c.id}>{c.nombre}</option>
                ))}
              </Select>
              {catSel?.jornal && (
                <p className="text-xs text-muted">
                  Jornal referencia: {formatearMonto(catSel.jornal, 'ARS')}
                </p>
              )}
            </div>
            <div className="space-y-2">
              <Label>Situación</Label>
              <Select
                value={situacion}
                onChange={(e) => setSituacion(e.target.value as SituacionFiscal)}
              >
                <option value="BLANCO">Declarado</option>
                <option value="NEGRO">No declarado</option>
              </Select>
            </div>
            <div className="space-y-2">
              <Label>Fecha de ingreso *</Label>
              <Input
                type="date"
                value={fechaIngreso}
                onChange={(e) => setFechaIngreso(e.target.value)}
                required
              />
            </div>
            <div className="space-y-2">
              <Label>Obra actual</Label>
              <Select value={obraActualId} onChange={(e) => setObraActualId(e.target.value)}>
                <option value="">— sin asignar —</option>
                {obras.map((o) => (
                  <option key={o.id} value={o.id}>{o.nombre}</option>
                ))}
              </Select>
            </div>
            <div className="space-y-2">
              <Label>Contacto</Label>
              <Input
                value={contacto}
                onChange={(e) => setContacto(e.target.value)}
                placeholder="Teléfono o mail"
              />
            </div>
            <div className="space-y-2 col-span-2">
              <Label>Observaciones</Label>
              <Input
                value={observaciones}
                onChange={(e) => setObservaciones(e.target.value)}
                maxLength={500}
              />
            </div>
            {!empleado && (
              <div className="space-y-2">
                <Label>Jornal</Label>
                <MoneyInput
                  value={jornal}
                  onChange={setJornal}
                  placeholder={catSel?.jornal ? `Default: ${catSel.jornal}` : ''}
                />
                {horaExtraDerivada != null && (
                  <p className="text-xs text-muted">
                    Hora extra: {formatearMonto(horaExtraDerivada, 'ARS')} (jornal / 8)
                  </p>
                )}
              </div>
            )}
          </div>
          <DialogFooter>
            <Button variant="outline" type="button" onClick={onClose}>Cancelar</Button>
            <Button type="submit" disabled={m.isPending}>
              {m.isPending ? <Loader2 className="h-4 w-4 animate-spin" /> : 'Guardar'}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
      {gestionCategoriasOpen && (
        <GestionCategoriasDialog
          onClose={() => setGestionCategoriasOpen(false)}
          onCategoriaCreada={(nueva) => {
            // Autoseleccionar la categoría recién creada
            setCategoriaId(nueva.id);
            if (!empleado && nueva.jornal && !jornal) setJornal(nueva.jornal);
            qc.invalidateQueries({ queryKey: ['categorias-empleados', { activo: true }] });
          }}
        />
      )}
      {gestionEmpresasOpen && (
        <GestionEmpresasDialog
          onClose={() => setGestionEmpresasOpen(false)}
          onEmpresaCreada={(nueva) => {
            setEmpresaId(nueva.id);
            qc.invalidateQueries({ queryKey: ['empresas', { activo: true }] });
          }}
        />
      )}
      {empleado && jornalDialogOpen && (
        <ActualizarJornalDialog
          empleadoId={empleado.id}
          jornalActual={empleado.legajo?.jornal ?? null}
          valorHoraExtraActual={empleado.legajo?.valorHoraExtra ?? null}
          onClose={() => setJornalDialogOpen(false)}
          onSaved={() => {
            qc.invalidateQueries({ queryKey: ['empleados'] });
            qc.invalidateQueries({ queryKey: ['empleado', empleado.id] });
            qc.invalidateQueries({ queryKey: ['empleado-jornales', empleado.id] });
          }}
        />
      )}
    </Dialog>
  );
}

