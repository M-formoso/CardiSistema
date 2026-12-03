import { useMemo, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { ArrowRight, Download, Loader2, Search } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Badge } from '@/components/ui/badge';
import { Combobox } from '@/components/ui/combobox';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table';
import { reportesService } from '@/services/reportesService';
import { movimientosService, type Movimiento, type TipoMovimiento } from '@/services/movimientosService';
import { obrasService } from '@/services/obrasService';
import { categoriasService } from '@/services/categoriasService';
import { beneficiariosService } from '@/services/beneficiariosService';
import { clientesService } from '@/services/clientesService';
import { formatearFecha, formatearMonto } from '@/lib/formatters';
import { MovimientoDetalleDialog } from '@/pages/billetera/MovimientoDetalleDialog';
import { MovimientoEditarDialog } from '@/pages/billetera/MovimientoEditarDialog';

export function ReportesPage() {
  const nav = useNavigate();
  const qc = useQueryClient();
  const [desde, setDesde] = useState('2026-01-01');
  const [hasta, setHasta] = useState(() => new Date().toISOString().slice(0, 10));

  // Buscador de movimientos en la misma página (reunión Dani 2/12: filtrar por
  // obra, empleado, contratista, cliente, proyecto sin entrar a cada obra).
  const [tipo, setTipo] = useState<TipoMovimiento | ''>('');
  const [obraId, setObraId] = useState('');
  const [clienteId, setClienteId] = useState('');
  const [categoriaId, setCategoriaId] = useState('');
  const [beneficiarioId, setBeneficiarioId] = useState('');
  const [q, setQ] = useState('');
  const [detalleId, setDetalleId] = useState<string | null>(null);
  const [editarMov, setEditarMov] = useState<Movimiento | null>(null);
  const refrescar = () => {
    qc.invalidateQueries({ queryKey: ['movimientos'] });
    qc.invalidateQueries({ queryKey: ['reportes'] });
  };

  // Trae TODAS las obras (activas + inactivas) para buscar en el historial.
  const { data: obras = [] } = useQuery({
    queryKey: ['obras', 'todas'],
    queryFn: () => obrasService.list(),
  });
  const { data: categorias = [] } = useQuery({
    queryKey: ['categorias', 'activas'],
    queryFn: () => categoriasService.list(true),
  });
  const { data: benes = [] } = useQuery({
    queryKey: ['beneficiarios', { activo: true }],
    queryFn: () => beneficiariosService.list({ activo: true }),
  });
  const { data: clientes = [] } = useQuery({
    queryKey: ['clientes', { activo: true }],
    queryFn: () => clientesService.list({ activo: true }),
  });

  // Si eligió un cliente, filtramos las obras por ese cliente
  const obrasDelCliente = useMemo(
    () => (clienteId ? obras.filter((o) => o.clienteId === clienteId) : obras),
    [obras, clienteId],
  );

  // Cuando hay cliente y no hay obra seleccionada, mando los IDs de todas sus
  // obras al filtro (el service no soporta "in" nativamente — hacemos la
  // búsqueda del lado cliente arriba del listado paginado).
  const efectivoObraId = obraId || undefined;

  const { data: listado, isLoading: loadingMovs } = useQuery({
    queryKey: [
      'movimientos',
      'reportes',
      { tipo, obraId: efectivoObraId, categoriaId, beneficiarioId, clienteId, desde, hasta, q },
    ],
    queryFn: async () => {
      const res = await movimientosService.list({
        tipo: tipo || undefined,
        obraId: efectivoObraId,
        categoriaId: categoriaId || undefined,
        beneficiarioId: beneficiarioId || undefined,
        desde,
        hasta,
        q: q || undefined,
        page: 1,
        pageSize: 100,
      });
      // Si hay cliente y no eligieron obra específica, filtramos del lado cliente
      if (clienteId && !obraId) {
        const idsObrasCliente = new Set(obrasDelCliente.map((o) => o.id));
        res.data = res.data.filter((m) =>
          m.imputaciones?.some((i) => idsObrasCliente.has(i.obraId)),
        );
      }
      return res;
    },
  });

  const totalFiltrosActivos =
    (tipo ? 1 : 0) +
    (obraId ? 1 : 0) +
    (clienteId ? 1 : 0) +
    (categoriaId ? 1 : 0) +
    (beneficiarioId ? 1 : 0) +
    (q ? 1 : 0);

  const { data: porObra = [], isLoading } = useQuery({
    queryKey: ['reportes', 'gasto-por-obra', { desde, hasta }],
    queryFn: () => reportesService.gastoPorObra({ desde, hasta }),
  });

  const { data: porCategoria = [] } = useQuery({
    queryKey: ['reportes', 'gasto-por-categoria', { desde, hasta }],
    queryFn: () => reportesService.gastoPorCategoria({ desde, hasta }),
  });

  const totalArs = porObra.reduce((acc, r) => acc + Number(r.gastadoArs), 0);
  const totalUsd = porObra.reduce((acc, r) => acc + Number(r.gastadoUsd), 0);

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-bold tracking-tight">Reportes</h1>
        <p className="text-sm text-muted">
          Gasto por obra contra lo contratado, y por categoría. Exportable a Excel.
        </p>
      </div>

      <div className="flex gap-3 flex-wrap items-end">
        <div className="space-y-1">
          <Label>Desde</Label>
          <Input type="date" value={desde} onChange={(e) => setDesde(e.target.value)} />
        </div>
        <div className="space-y-1">
          <Label>Hasta</Label>
          <Input type="date" value={hasta} onChange={(e) => setHasta(e.target.value)} />
        </div>
        <div className="flex gap-2 ml-auto">
          <Button
            variant="outline"
            onClick={() => reportesService.downloadGastoPorObraExcel({ desde, hasta })}
          >
            <Download className="h-4 w-4 mr-1" />
            Gasto por obra (Excel)
          </Button>
          <Button
            variant="outline"
            onClick={() => reportesService.downloadMovimientosExcel({ desde, hasta })}
          >
            <Download className="h-4 w-4 mr-1" />
            Movimientos (Excel)
          </Button>
        </div>
      </div>

      <div>
        <div className="flex items-end justify-between mb-2 gap-2">
          <h2 className="text-lg font-semibold">Gasto por obra</h2>
          <span className="text-xs text-muted">Clic en una obra para ver detalle con gráficos</span>
        </div>
        <div className="rounded-lg border border-border bg-card">
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>Obra</TableHead>
                <TableHead>Tipo</TableHead>
                <TableHead>Estado</TableHead>
                <TableHead>Gastado ARS</TableHead>
                <TableHead>Gastado USD</TableHead>
                <TableHead>Contratado</TableHead>
                <TableHead>Restante</TableHead>
                <TableHead>% Consumido</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {isLoading && (
                <TableRow>
                  <TableCell colSpan={8} className="text-center text-muted py-8">
                    <Loader2 className="inline h-4 w-4 animate-spin mr-2" />
                    Calculando…
                  </TableCell>
                </TableRow>
              )}
              {!isLoading && porObra.length === 0 && (
                <TableRow>
                  <TableCell colSpan={8} className="text-center text-muted py-8">
                    No hay datos en el período.
                  </TableCell>
                </TableRow>
              )}
              {porObra.map((o) => {
                const pct = o.porcentajeConsumido ? Number(o.porcentajeConsumido) : null;
                return (
                  <TableRow
                    key={o.obraId}
                    className="cursor-pointer"
                    onClick={() => nav(`/reportes/obras/${o.obraId}?desde=${desde}&hasta=${hasta}`)}
                  >
                    <TableCell className="font-medium">
                      <span className="flex items-center gap-1 group">
                        {o.nombre}
                        <ArrowRight className="h-3 w-3 text-muted opacity-0 group-hover:opacity-100 transition-opacity" />
                      </span>
                    </TableCell>
                    <TableCell>
                      <Badge variant="muted">{o.tipo}</Badge>
                    </TableCell>
                    <TableCell className="text-xs text-muted">{o.estado}</TableCell>
                    <TableCell className="num">{formatearMonto(o.gastadoArs, 'ARS')}</TableCell>
                    <TableCell className="num">{formatearMonto(o.gastadoUsd, 'USD')}</TableCell>
                    <TableCell className="num">
                      {o.contratado && o.monedaContrato
                        ? formatearMonto(o.contratado, o.monedaContrato)
                        : '—'}
                    </TableCell>
                    <TableCell className="num">
                      {o.restante && o.monedaContrato
                        ? formatearMonto(o.restante, o.monedaContrato)
                        : '—'}
                    </TableCell>
                    <TableCell>
                      {pct != null ? (
                        <Badge variant={pct >= 100 ? 'danger' : pct >= 80 ? 'warning' : 'default'}>
                          {pct.toFixed(1)}%
                        </Badge>
                      ) : (
                        '—'
                      )}
                    </TableCell>
                  </TableRow>
                );
              })}
              {porObra.length > 0 && (
                <TableRow className="font-bold">
                  <TableCell colSpan={3}>Totales</TableCell>
                  <TableCell className="num">{formatearMonto(totalArs, 'ARS')}</TableCell>
                  <TableCell className="num">{formatearMonto(totalUsd, 'USD')}</TableCell>
                  <TableCell colSpan={3}></TableCell>
                </TableRow>
              )}
            </TableBody>
          </Table>
        </div>
      </div>

      {/* Buscador global de movimientos — reunión Dani 2/12 */}
      <div>
        <div className="flex items-end justify-between mb-2 gap-2 flex-wrap">
          <h2 className="text-lg font-semibold">Buscar movimientos</h2>
          <span className="text-xs text-muted">
            Filtros combinables · click en una fila abre el detalle
          </span>
        </div>
        <div className="rounded-lg border border-border bg-card p-3 space-y-3">
          <div className="grid grid-cols-2 md:grid-cols-4 lg:grid-cols-6 gap-2">
            <Combobox
              size="sm"
              options={[
                { value: 'INGRESO', label: 'Ingresos' },
                { value: 'EGRESO', label: 'Egresos' },
              ]}
              value={tipo}
              onChange={(v) => setTipo(v as TipoMovimiento | '')}
              allLabel="Todos los tipos"
            />
            <Combobox
              size="sm"
              options={clientes.map((c) => ({ value: c.id, label: c.nombre }))}
              value={clienteId}
              onChange={(v) => {
                setClienteId(v);
                setObraId(''); // al cambiar cliente, reset de obra
              }}
              allLabel="Todos los clientes"
              searchPlaceholder="Buscar cliente…"
              emptyText="Sin clientes"
            />
            <Combobox
              size="sm"
              options={obrasDelCliente.map((o) => ({
                value: o.id,
                label: o.nombre,
                hint: o.tipo,
              }))}
              value={obraId}
              onChange={setObraId}
              allLabel={clienteId ? 'Todas las obras del cliente' : 'Todas las obras'}
              searchPlaceholder="Buscar obra…"
              emptyText="Sin obras"
            />
            <Combobox
              size="sm"
              options={categorias.map((c) => ({ value: c.id, label: c.nombre, hint: c.codigo }))}
              value={categoriaId}
              onChange={setCategoriaId}
              allLabel="Todas las categorías"
              searchPlaceholder="Buscar categoría…"
            />
            <Combobox
              size="sm"
              options={benes.map((b) => ({ value: b.id, label: b.nombre, hint: b.tipo }))}
              value={beneficiarioId}
              onChange={setBeneficiarioId}
              allLabel="Todos los proveedores / empleados"
              searchPlaceholder="Buscar…"
            />
            <div className="relative">
              <Search className="h-3.5 w-3.5 absolute left-2 top-1/2 -translate-y-1/2 text-muted" />
              <Input
                placeholder="Buscar en descripción…"
                value={q}
                onChange={(e) => setQ(e.target.value)}
                className="pl-7 h-8 text-xs"
              />
            </div>
          </div>
          {totalFiltrosActivos > 0 && (
            <div className="flex items-center gap-2">
              <span className="text-[11px] text-muted">
                {totalFiltrosActivos} filtro{totalFiltrosActivos === 1 ? '' : 's'} activo
                {totalFiltrosActivos === 1 ? '' : 's'}
              </span>
              <Button
                variant="ghost"
                size="sm"
                className="h-7 text-xs"
                onClick={() => {
                  setTipo('');
                  setObraId('');
                  setClienteId('');
                  setCategoriaId('');
                  setBeneficiarioId('');
                  setQ('');
                }}
              >
                Limpiar
              </Button>
            </div>
          )}
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>Fecha</TableHead>
                <TableHead>Tipo</TableHead>
                <TableHead>Caja</TableHead>
                <TableHead className="text-right">Monto</TableHead>
                <TableHead>Obra(s)</TableHead>
                <TableHead>Categoría</TableHead>
                <TableHead>Beneficiario</TableHead>
                <TableHead>Descripción</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {loadingMovs && (
                <TableRow>
                  <TableCell colSpan={8} className="text-center text-muted py-6">
                    <Loader2 className="inline h-4 w-4 animate-spin mr-2" />
                    Buscando…
                  </TableCell>
                </TableRow>
              )}
              {!loadingMovs && (listado?.data ?? []).length === 0 && (
                <TableRow>
                  <TableCell colSpan={8} className="text-center text-muted py-6">
                    Sin movimientos para los filtros.
                  </TableCell>
                </TableRow>
              )}
              {(listado?.data ?? []).map((m) => {
                const obrasLabel = m.imputaciones?.length
                  ? m.imputaciones.length >= 3
                    ? `Gasto general (${m.imputaciones.length})`
                    : m.imputaciones.map((i) => i.obra.nombre).join(', ')
                  : '—';
                return (
                  <TableRow
                    key={m.id}
                    className="cursor-pointer"
                    onClick={() => setDetalleId(m.id)}
                  >
                    <TableCell className="num text-xs">{formatearFecha(m.fecha)}</TableCell>
                    <TableCell>
                      <Badge
                        variant={
                          m.tipo === 'INGRESO' ? 'success' : m.tipo === 'EGRESO' ? 'danger' : 'muted'
                        }
                      >
                        {m.tipo}
                      </Badge>
                    </TableCell>
                    <TableCell className="text-xs">{m.caja?.nombre}</TableCell>
                    <TableCell className="num font-medium text-right">
                      {formatearMonto(m.monto, m.moneda)}
                    </TableCell>
                    <TableCell className="text-xs max-w-[180px] truncate">{obrasLabel}</TableCell>
                    <TableCell className="text-xs text-muted">{m.categoria?.nombre ?? '—'}</TableCell>
                    <TableCell className="text-xs">{m.beneficiario?.nombre ?? '—'}</TableCell>
                    <TableCell className="text-xs max-w-xs truncate">
                      {m.descripcion ?? '—'}
                    </TableCell>
                  </TableRow>
                );
              })}
            </TableBody>
          </Table>
          {listado && listado.total > listado.data.length && (
            <p className="text-xs text-muted">
              Mostrando los primeros {listado.data.length} de {listado.total}. Ajustá los filtros
              para acotar la búsqueda.
            </p>
          )}
        </div>
      </div>

      <div>
        <h2 className="text-lg font-semibold mb-2">Gasto por categoría</h2>
        <div className="rounded-lg border border-border bg-card">
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>Categoría</TableHead>
                <TableHead>Movimientos</TableHead>
                <TableHead>Total ARS</TableHead>
                <TableHead>Total USD</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {porCategoria.length === 0 && (
                <TableRow>
                  <TableCell colSpan={4} className="text-center text-muted py-6">
                    Sin datos.
                  </TableCell>
                </TableRow>
              )}
              {porCategoria.map((c) => (
                <TableRow key={c.categoriaId}>
                  <TableCell>
                    <span className="font-mono text-xs text-muted mr-2">{c.codigo}</span>
                    {c.nombre}
                  </TableCell>
                  <TableCell className="num">{c.cantidad}</TableCell>
                  <TableCell className="num">{formatearMonto(c.ars, 'ARS')}</TableCell>
                  <TableCell className="num">{formatearMonto(c.usd, 'USD')}</TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        </div>
      </div>

      <MovimientoDetalleDialog
        movimientoId={detalleId}
        onClose={() => setDetalleId(null)}
        onChanged={refrescar}
        onEditar={(mov) => {
          setDetalleId(null);
          setEditarMov(mov);
        }}
      />
      <MovimientoEditarDialog
        movimiento={editarMov}
        onClose={() => setEditarMov(null)}
        onSaved={refrescar}
      />
    </div>
  );
}
