import { useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { toast } from 'sonner';
import {
  ArrowLeftRight,
  ChevronDown,
  Loader2,
  Minus,
  Plus,
  Printer,
  RefreshCw,
  Search,
  ScrollText,
  Settings2,
  TrendingUp,
  Wallet,
  ArrowDownRight,
  ArrowUpRight,
  ArrowLeftRight as IconoTransfer,
} from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Select } from '@/components/ui/select';
import { Combobox } from '@/components/ui/combobox';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table';
import { cajasService } from '@/services/cajasService';
import { obrasService } from '@/services/obrasService';
import { categoriasService } from '@/services/categoriasService';
import { beneficiariosService } from '@/services/beneficiariosService';
import { chequesService } from '@/services/chequesService';
import {
  movimientosService,
  type Movimiento,
  type TipoMovimiento,
} from '@/services/movimientosService';
import { formatearFecha, formatearFechaHora, formatearMonto } from '@/lib/formatters';
import { NuevoEgresoDialog } from '@/pages/movimientos/NuevoEgresoDialog';
import { NuevoIngresoDialog } from '@/pages/movimientos/NuevoIngresoDialog';
import { TransferirDialog } from '@/pages/movimientos/TransferirDialog';
import { CambioMonedaDialog } from '@/pages/movimientos/CambioMonedaDialog';
import { RetiroDuenoDialog } from '@/pages/movimientos/RetiroDuenoDialog';
import { CarteraChequesDialog } from './CarteraChequesDialog';
import { NuevoChequeDialog } from './NuevoChequeDialog';
import { GestionCuentasDialog } from './GestionCuentasDialog';
import { MovimientoDetalleDialog } from './MovimientoDetalleDialog';
import { MovimientoEditarDialog } from './MovimientoEditarDialog';
import { CotizacionBadge } from '@/components/layout/CotizacionBadge';
import { Pagination } from '@/components/ui/pagination';
import { FitText } from '@/components/ui/fit-text';
import { BarraSeleccion, CasillaSeleccion } from './seleccion';
import { useSeleccion, type Seleccion } from './useSeleccion';
import { ListaMovimientosMobile } from './ListaMovimientosMobile';
import { ColumnFilter, ListaFiltrable } from '@/components/ui/column-filter';
import { Landmark, Filter, HandCoins } from 'lucide-react';
import {
  Dialog,
  DialogContent,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import { Label } from '@/components/ui/label';

type MonedaFiltro = 'TODAS' | 'ARS' | 'USD';

export function BilleteraPage() {
  const qc = useQueryClient();

  // ---------- Filtros ----------
  const [cajaId, setCajaId] = useState<string>('');
  const [moneda, setMoneda] = useState<MonedaFiltro>('TODAS');
  // Reunión Dani 2/12: por defecto NO filtrar por fecha (trae todo). Si el
  // usuario quiere acotar, abre el filtro de la columna Fecha y carga rango.
  const [desde, setDesde] = useState<string>('');
  const [hasta, setHasta] = useState<string>('');
  const [tipo, setTipo] = useState<TipoMovimiento | ''>('');
  const [obraId, setObraId] = useState<string>('');
  const [categoriaId, setCategoriaId] = useState<string>('');
  const [beneficiarioId, setBeneficiarioId] = useState<string>('');
  const [q, setQ] = useState('');
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState(50);

  // ---------- Dialogs ----------
  const [openEgreso, setOpenEgreso] = useState(false);
  const [openIngreso, setOpenIngreso] = useState(false);
  const [openTransfer, setOpenTransfer] = useState(false);
  const [openRetiroDueno, setOpenRetiroDueno] = useState(false);
  const [openCambio, setOpenCambio] = useState(false);
  const [openCartera, setOpenCartera] = useState(false);
  const [openNuevoCheque, setOpenNuevoCheque] = useState(false);
  const [openCuentas, setOpenCuentas] = useState(false);
  const [openFiltrosMovsMobile, setOpenFiltrosMovsMobile] = useState(false);

  // ---------- Selección múltiple ----------
  // Reunión Dani 26/11: sumar varios movimientos. La casilla aparece al pasar
  // el mouse (o con el modo selección activo); Shift+clic elige un rango.
  const seleccion = useSeleccion();
  const limpiarSeleccion = seleccion.limpiar;

  // ---------- Data ----------
  const { data: cajas = [], isFetched: cajasCargadas } = useQuery({
    queryKey: ['cajas', 'activas'],
    queryFn: () => cajasService.list(true),
  });
  // Pedido de Cardi (22/12): la Billetera abre siempre en la caja de efectivo
  // en pesos. Se aplica una sola vez al entrar; después el usuario elige
  // otra caja o "Todas" libremente.
  const [cajaInicialAplicada, setCajaInicialAplicada] = useState(false);
  useEffect(() => {
    if (cajaInicialAplicada || !cajasCargadas) return;
    const efectivo =
      cajas.find((c) => c.nombre.trim().toLowerCase() === 'caja efectivo') ??
      cajas.find((c) => c.tipo === 'EFECTIVO' && c.moneda === 'ARS');
    if (efectivo) setCajaId(efectivo.id);
    setCajaInicialAplicada(true);
  }, [cajas, cajasCargadas, cajaInicialAplicada]);
  const { data: saldos = [] } = useQuery({
    queryKey: ['cajas', 'saldos'],
    queryFn: cajasService.saldos,
  });
  // Trae TODAS las obras (activas e inactivas) para que el filtro pueda
  // buscar movimientos históricos de obras ya desactivadas (Dani 3/12).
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
  // Cheques por vencer en los próximos 7 días — compartido con la campanita.
  const { data: chequesPorVencer = [] } = useQuery({
    queryKey: ['cheques', 'por-vencer', 7],
    queryFn: () => chequesService.porVencer(7),
    staleTime: 60_000,
  });
  const { data: listado, isPending: loadingMovs } = useQuery({
    queryKey: [
      'movimientos',
      { cajaId, tipo, obraId, categoriaId, beneficiarioId, desde, hasta, q, page, pageSize },
    ],
    queryFn: () =>
      movimientosService.list({
        cajaId: cajaId || undefined,
        tipo: tipo || undefined,
        obraId: obraId || undefined,
        categoriaId: categoriaId || undefined,
        beneficiarioId: beneficiarioId || undefined,
        desde,
        hasta,
        q: q || undefined,
        page,
        pageSize,
      }),
    // Espera a saber la caja por defecto, así no trae primero "todas".
    enabled: cajaInicialAplicada,
  });

  // Reset a página 1 al cambiar cualquier filtro
  useEffect(() => {
    setPage(1);
  }, [cajaId, tipo, obraId, categoriaId, beneficiarioId, desde, hasta, q, pageSize]);

  // ---------- Acciones ----------
  const [detalleId, setDetalleId] = useState<string | null>(null);
  const [editarMov, setEditarMov] = useState<Movimiento | null>(null);

  const refrescar = () => {
    qc.invalidateQueries({ queryKey: ['movimientos'] });
    qc.invalidateQueries({ queryKey: ['cajas', 'saldos'] });
    qc.invalidateQueries({ queryKey: ['cheques'] });
    qc.invalidateQueries({ queryKey: ['certificaciones'] });
    qc.invalidateQueries({ queryKey: ['liquidaciones'] });
  };

  // ---------- Atajos ----------
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (
        e.target instanceof HTMLInputElement ||
        e.target instanceof HTMLTextAreaElement ||
        e.target instanceof HTMLSelectElement
      )
        return;
      if (e.key === 'n') {
        e.preventDefault();
        setOpenIngreso(true);
      }
      if (e.key === 'e') {
        e.preventDefault();
        setOpenEgreso(true);
      }
      if (e.key === 't') {
        e.preventDefault();
        setOpenTransfer(true);
      }
      if (e.key === 'Escape') limpiarSeleccion();
      if (e.key === '/') {
        e.preventDefault();
        document.querySelector<HTMLInputElement>('[data-mov-search]')?.focus();
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [limpiarSeleccion]);

  return (
    // -m-* neutraliza el padding del <main>; el h-[calc(100%+N)] compensa
    // ese padding en la altura para que la Billetera ocupe el main completo.
    <div className="-m-4 sm:-m-6 lg:-m-8 h-[calc(100%+2rem)] sm:h-[calc(100%+3rem)] lg:h-[calc(100%+4rem)] flex flex-col">
      {/* ==================== HERO (reunión Dani 27/11 v7) ====================
          Hero compacto en una sola fila: selector cuenta + saldo + cartera
          de cheques. Todo en ~100px de alto para dejar el mayor espacio a
          los movimientos (la barra blanca). Cliente reportó que en su
          computadora solo se veía 1 fila. */}
      <div
        className="shrink-0 relative bg-accent text-white px-4 sm:px-8 lg:px-12 pt-3 pb-3 shadow-lg"
        style={{
          backgroundImage:
            'radial-gradient(500px 180px at 15% -40px, rgba(67,144,182,0.5), transparent 70%), radial-gradient(500px 180px at 85% -20px, rgba(100,180,220,0.3), transparent 70%)',
        }}
      >
        <div className="flex items-center justify-between gap-3 flex-wrap mb-2">
          <h1 className="text-lg font-bold tracking-tight">Billetera</h1>
          <div className="flex gap-2 flex-wrap items-center">
            <CotizacionBadge variant="dark" />
            <NuevoMenu
              onIngreso={() => setOpenIngreso(true)}
              onEgreso={() => setOpenEgreso(true)}
              onTransferir={() => setOpenTransfer(true)}
              onCambio={() => setOpenCambio(true)}
              onCheque={() => setOpenNuevoCheque(true)}
            />
            <HerramientasMenu
              onCartera={() => setOpenCartera(true)}
              onCuentas={() => setOpenCuentas(true)}
              onRetiroDueno={() => setOpenRetiroDueno(true)}
              onRefrescar={refrescar}
            />
          </div>
        </div>

        {/* Selector cuenta + saldo + cartera cheques — TODO en una sola fila
            (reunión Dani 27/11 v7) para optimizar altura vertical. */}
        <SelectorCajaConSaldo
          cajas={cajas}
          saldos={saldos}
          cajaId={cajaId}
          onCajaChange={setCajaId}
          onAbrirCartera={() => setOpenCartera(true)}
          chequesPorVencer={chequesPorVencer.length}
        />
      </div>

      {/* ==================== BODY ====================
          Mini-barra solo con acciones. Los filtros bajan a la tabla
          (una fila sticky por debajo del header, uno por columna). */}
      <div className="flex-1 min-h-0 flex flex-col bg-card">
        <div className="shrink-0 border-b border-border px-4 sm:px-6 lg:px-8 py-2 bg-card flex items-center gap-3 flex-wrap">
          <h2 className="text-xs font-semibold text-muted uppercase tracking-wider shrink-0">
            Movimientos
          </h2>
          {/* Mobile: dialog de filtros (más compacto que tener 8 combos en pantalla chica) */}
          <Button
            variant="outline"
            size="sm"
            onClick={() => setOpenFiltrosMovsMobile(true)}
            className="md:hidden h-8 text-xs"
          >
            <Filter className="h-3.5 w-3.5 mr-1" />
            Filtros
            {(cajaId || moneda !== 'TODAS' || tipo || obraId || categoriaId || beneficiarioId || q) && (
              <span className="ml-1 h-1.5 w-1.5 rounded-full bg-primary" />
            )}
          </Button>
          <div className="hidden md:flex items-center gap-2 flex-1">
            {/* Buscador libre — reunión Dani 26/11 v4: ancho generoso, ocupa
                el espacio disponible entre "Movimientos" y los botones de la
                derecha. */}
            <div className="relative flex-1 max-w-2xl">
              <Search className="h-4 w-4 absolute left-2.5 top-1/2 -translate-y-1/2 text-muted" />
              <Input
                data-mov-search
                placeholder="Buscar en descripción… (presioná / para enfocar)"
                value={q}
                onChange={(e) => setQ(e.target.value)}
                className="pl-8 h-8 text-sm w-full"
              />
            </div>
            <div className="flex items-center gap-2 ml-auto">
            {(cajaId || moneda !== 'TODAS' || tipo || obraId || categoriaId || beneficiarioId || q) && (
              <Button
                variant="ghost"
                size="sm"
                className="h-8 text-xs"
                onClick={() => {
                  setCajaId('');
                  setMoneda('TODAS');
                  setTipo('');
                  setObraId('');
                  setCategoriaId('');
                  setBeneficiarioId('');
                  setQ('');
                }}
              >
                Limpiar filtros
              </Button>
            )}
            <span className="text-[11px] text-muted">
              {listado?.total ?? 0} registros
            </span>
            <Button
              variant="outline"
              size="sm"
              className="h-8 text-xs"
              title={
                seleccion.activo
                  ? 'PDF solo con los movimientos seleccionados'
                  : 'PDF con todos los movimientos filtrados'
              }
              onClick={async () => {
                try {
                  // Con algo seleccionado imprime solo eso; si no, todo lo filtrado.
                  const blob = await movimientosService.pdfBlob(
                    seleccion.activo
                      ? { ids: [...seleccion.seleccionados.keys()] }
                      : {
                          cajaId: cajaId || undefined,
                          tipo: tipo || undefined,
                          obraId: obraId || undefined,
                          categoriaId: categoriaId || undefined,
                          beneficiarioId: beneficiarioId || undefined,
                          desde,
                          hasta,
                          q: q || undefined,
                        },
                  );
                  const url = URL.createObjectURL(blob);
                  window.open(url, '_blank');
                  setTimeout(() => URL.revokeObjectURL(url), 30_000);
                } catch {
                  toast.error('No se pudo generar el PDF');
                }
              }}
            >
              <Printer className="h-3.5 w-3.5 mr-1" />
              {seleccion.activo
                ? `Imprimir ${seleccion.seleccionados.size} seleccionado${seleccion.seleccionados.size === 1 ? '' : 's'}`
                : 'Imprimir'}
            </Button>
            </div>
          </div>
        </div>

        {/* Tabla scrolleable — ocupa todo el espacio libre.
            Patrón Airtable/Linear (reunión Dani 27/11 v8): cada columna
            tiene un icono de filtro al lado del nombre. Al tocarlo se abre
            un popover flotante con el input del filtro. Gana una fila de
            alto completa vs tener los filtros siempre visibles. */}
        <div className="flex-1 min-h-0 overflow-y-auto">
          {/* Celular: tarjetas agrupadas por día */}
          {loadingMovs ? (
            <div className="md:hidden text-center text-muted py-8 text-sm">
              <Loader2 className="inline h-4 w-4 animate-spin mr-2" />
              Cargando…
            </div>
          ) : listado?.data.length === 0 ? (
            <div className="md:hidden text-center text-muted py-10 px-6 text-sm">
              Sin movimientos con estos filtros.
            </div>
          ) : (
            <ListaMovimientosMobile
              movimientos={listado?.data ?? []}
              seleccion={seleccion}
              onDetalle={setDetalleId}
              totalObrasActivas={obras.length}
            />
          )}
          <Table className="hidden md:table">
            <TableHeader className="[&_th]:bg-card [&_th]:z-10">
              <TableRow className="[&_th]:sticky [&_th]:top-0 [&_th]:border-b [&_th]:border-border [&_th]:shadow-[0_1px_0_0_hsl(var(--border))]">
                <TableHead className="pl-4 sm:pl-6 lg:pl-8">
                  <div className="flex items-center gap-1 group">
                    <CasillaPagina seleccion={seleccion} visibles={listado?.data ?? []} />
                    Fecha
                    <ColumnFilter
                      activo={!!(desde || hasta)}
                      title="Filtrar por fecha"
                      onClear={() => {
                        setDesde('');
                        setHasta('');
                      }}
                    >
                      <label className="flex items-center gap-2">
                        <span className="text-[10px] font-semibold uppercase tracking-wider text-muted shrink-0 w-10">
                          Desde
                        </span>
                        <Input
                          type="date"
                          value={desde}
                          onChange={(e) => setDesde(e.target.value)}
                          className="h-7 flex-1 text-[11px] px-1.5"
                          aria-label="Desde"
                        />
                      </label>
                      <label className="flex items-center gap-2">
                        <span className="text-[10px] font-semibold uppercase tracking-wider text-muted shrink-0 w-10">
                          Hasta
                        </span>
                        <Input
                          type="date"
                          value={hasta}
                          onChange={(e) => setHasta(e.target.value)}
                          className="h-7 flex-1 text-[11px] px-1.5"
                          aria-label="Hasta"
                        />
                      </label>
                    </ColumnFilter>
                  </div>
                </TableHead>
                <TableHead>
                  <span
                    className="text-[11px] font-medium text-muted"
                    title="Momento en que se cargó al sistema"
                  >
                    Cargado
                  </span>
                </TableHead>
                <TableHead>
                  <div className="flex items-center gap-1">
                    Caja
                    <ColumnFilter
                      activo={!!cajaId}
                      title="Filtrar por caja"
                      onClear={() => setCajaId('')}
                    >
                      <ListaFiltrable
                        options={cajas.map((c) => ({ value: c.id, label: c.nombre, hint: c.moneda }))}
                        value={cajaId}
                        onChange={setCajaId}
                        allLabel="Todas las cajas"
                        searchPlaceholder="Buscar caja…"
                      />
                    </ColumnFilter>
                  </div>
                </TableHead>
                <TableHead className="text-right pr-3">
                  <div className="flex items-center gap-1 justify-end">
                    Monto
                    <ColumnFilter
                      activo={moneda !== 'TODAS' || !!tipo}
                      title="Filtrar monto"
                      onClear={() => {
                        setMoneda('TODAS');
                        setTipo('');
                      }}
                      align="right"
                    >
                      <div className="space-y-2">
                        <label className="block space-y-1">
                          <span className="text-[10px] font-semibold uppercase tracking-wider text-muted">
                            Tipo
                          </span>
                          <Select
                            value={tipo}
                            onChange={(e) => setTipo(e.target.value as TipoMovimiento | '')}
                            className="h-8 w-full text-xs"
                          >
                            <option value="">Todos</option>
                            <option value="INGRESO">Ingresos</option>
                            <option value="EGRESO">Egresos</option>
                          </Select>
                        </label>
                        <label className="block space-y-1">
                          <span className="text-[10px] font-semibold uppercase tracking-wider text-muted">
                            Moneda
                          </span>
                          <Select
                            value={moneda}
                            onChange={(e) => setMoneda(e.target.value as MonedaFiltro)}
                            className="h-8 w-full text-xs"
                          >
                            <option value="TODAS">Todas</option>
                            <option value="ARS">ARS</option>
                            <option value="USD">USD</option>
                          </Select>
                        </label>
                      </div>
                    </ColumnFilter>
                  </div>
                </TableHead>
                <TableHead>
                  <div className="flex items-center gap-1">
                    Obra(s)
                    <ColumnFilter
                      activo={!!obraId}
                      title="Filtrar por obra"
                      onClear={() => setObraId('')}
                    >
                      <ListaFiltrable
                        options={obras.map((o) => ({ value: o.id, label: o.nombre, hint: o.tipo }))}
                        value={obraId}
                        onChange={setObraId}
                        allLabel="Todas las obras"
                        searchPlaceholder="Buscar obra…"
                        emptyText="Ninguna obra"
                      />
                    </ColumnFilter>
                  </div>
                </TableHead>
                <TableHead>
                  <div className="flex items-center gap-1">
                    Categoría
                    <ColumnFilter
                      activo={!!categoriaId}
                      title="Filtrar por categoría"
                      onClear={() => setCategoriaId('')}
                    >
                      <ListaFiltrable
                        options={categorias.map((c) => ({ value: c.id, label: c.nombre, hint: c.codigo }))}
                        value={categoriaId}
                        onChange={setCategoriaId}
                        allLabel="Todas las categorías"
                        searchPlaceholder="Buscar categoría…"
                        emptyText="Ninguna"
                      />
                    </ColumnFilter>
                  </div>
                </TableHead>
                <TableHead>
                  <div className="flex items-center gap-1">
                    Beneficiario
                    <ColumnFilter
                      activo={!!beneficiarioId}
                      title="Filtrar por proveedor / origen"
                      onClear={() => setBeneficiarioId('')}
                      align="right"
                    >
                      <ListaFiltrable
                        options={benes.map((b) => ({ value: b.id, label: b.nombre, hint: b.tipo }))}
                        value={beneficiarioId}
                        onChange={setBeneficiarioId}
                        allLabel="Todos los proveedores"
                        searchPlaceholder="Buscar…"
                        emptyText="Ninguno"
                      />
                    </ColumnFilter>
                  </div>
                </TableHead>
                <TableHead className="pr-4 sm:pr-6 lg:pr-8">Descripción</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {loadingMovs && (
                <TableRow>
                  <TableCell colSpan={9} className="text-center text-muted py-8">
                    <Loader2 className="inline h-4 w-4 animate-spin mr-2" />
                    Cargando…
                  </TableCell>
                </TableRow>
              )}
              {!loadingMovs && listado?.data.length === 0 && (
                <TableRow>
                  <TableCell colSpan={9} className="text-center text-muted py-8">
                    Sin movimientos en el período. Ampliá las fechas o cargá el primero arriba.
                  </TableCell>
                </TableRow>
              )}
              {listado?.data.map((m) => (
                <MovimientoRow
                  key={m.id}
                  m={m}
                  onDetalle={() => setDetalleId(m.id)}
                  selected={seleccion.tiene(m.id)}
                  modoSeleccion={seleccion.activo}
                  onToggleSelected={(e) =>
                    seleccion.toggle(m, { rango: e.shiftKey, visibles: listado?.data ?? [] })
                  }
                  totalObrasActivas={obras.length}
                />
              ))}
            </TableBody>
          </Table>
        </div>

        {/* Footer fijo abajo: paginación + atajos */}
        <div className="shrink-0 border-t border-border bg-card">
          {listado && (
            <Pagination
              total={listado.total}
              page={page}
              pageSize={pageSize}
              onPageChange={setPage}
              onPageSizeChange={setPageSize}
            />
          )}
          {/* Atajos de teclado — compactos, solo desktop XL (en pantallas chicas
              se oculta para ganar alto vertical para los movimientos) */}
          <div className="hidden xl:flex text-[10px] text-muted px-4 sm:px-6 lg:px-8 py-1 border-t border-border items-center justify-between flex-wrap gap-2">
            <span>
              Atajos: <kbd className="px-1 border rounded">n</kbd> ingreso ·{' '}
              <kbd className="px-1 border rounded">e</kbd> egreso ·{' '}
              <kbd className="px-1 border rounded">t</kbd> transferir ·{' '}
              <kbd className="px-1 border rounded">/</kbd> buscar
            </span>
          </div>
        </div>
      </div>

      {/* ==================== DIALOGS ==================== */}
      <NuevoEgresoDialog
        open={openEgreso}
        onOpenChange={setOpenEgreso}
        onCreated={() => {
          setOpenEgreso(false);
          refrescar();
        }}
      />
      <NuevoIngresoDialog
        open={openIngreso}
        onOpenChange={setOpenIngreso}
        onCreated={() => {
          setOpenIngreso(false);
          refrescar();
        }}
      />
      <TransferirDialog
        open={openTransfer}
        onOpenChange={setOpenTransfer}
        onCreated={() => {
          setOpenTransfer(false);
          refrescar();
        }}
      />
      <CambioMonedaDialog
        open={openCambio}
        onOpenChange={setOpenCambio}
        onCreated={() => {
          setOpenCambio(false);
          refrescar();
        }}
      />
      <NuevoChequeDialog
        open={openNuevoCheque}
        onOpenChange={setOpenNuevoCheque}
        onCreated={() => {
          setOpenNuevoCheque(false);
          refrescar();
        }}
      />
      {openCartera && <CarteraChequesDialog onClose={() => setOpenCartera(false)} />}
      {openCuentas && <GestionCuentasDialog onClose={() => setOpenCuentas(false)} />}
      <RetiroDuenoDialog
        open={openRetiroDueno}
        onOpenChange={setOpenRetiroDueno}
        onCreated={() => {
          setOpenRetiroDueno(false);
          refrescar();
        }}
      />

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

      {/* Dialog único de filtros (mobile) — ahora cubre todo: fecha, caja,
          moneda, tipo, obra, categoría, proveedor, buscador. */}
      {openFiltrosMovsMobile && (
        <FiltrosMovimientosMobile
          cajas={cajas}
          cajaId={cajaId}
          setCajaId={setCajaId}
          moneda={moneda}
          setMoneda={setMoneda}
          desde={desde}
          setDesde={setDesde}
          hasta={hasta}
          setHasta={setHasta}
          obras={obras}
          categorias={categorias}
          benes={benes}
          tipo={tipo}
          setTipo={setTipo}
          obraId={obraId}
          setObraId={setObraId}
          categoriaId={categoriaId}
          setCategoriaId={setCategoriaId}
          beneficiarioId={beneficiarioId}
          setBeneficiarioId={setBeneficiarioId}
          q={q}
          setQ={setQ}
          onClose={() => setOpenFiltrosMovsMobile(false)}
        />
      )}

      {/* Barra fija abajo con la suma de lo seleccionado. */}
      {seleccion.activo && (
        <BarraSeleccion seleccion={seleccion} visibles={listado?.data ?? []} />
      )}

      {/* Celular: botón flotante para cargar un egreso con el pulgar. Se
          oculta mientras hay selección para no tapar la barra de totales. */}
      {!seleccion.activo && (
        <button
          type="button"
          onClick={() => setOpenEgreso(true)}
          className="md:hidden fixed right-4 bottom-20 z-30 h-14 w-14 rounded-full bg-primary text-primary-foreground shadow-xl flex items-center justify-center active:scale-95 transition-transform"
          aria-label="Nuevo egreso"
        >
          <Plus className="h-6 w-6" />
        </button>
      )}
    </div>
  );
}

/** Casilla del encabezado: suma o saca toda la página de una vez. */
function CasillaPagina({ seleccion, visibles }: { seleccion: Seleccion; visibles: Movimiento[] }) {
  const marcados = visibles.filter((m) => seleccion.tiene(m.id)).length;
  const todos = visibles.length > 0 && marcados === visibles.length;
  return (
    <CasillaSeleccion
      marcada={todos}
      parcial={marcados > 0 && !todos}
      visible={seleccion.activo}
      etiqueta={todos ? 'Quitar la página de la selección' : 'Seleccionar toda la página'}
      onClick={() => (todos ? seleccion.quitarVarios(visibles) : seleccion.agregarVarios(visibles))}
    />
  );
}

// ======================================================================
// Dialog único de filtros (mobile)
// ======================================================================

function FiltrosMovimientosMobile({
  cajas,
  cajaId,
  setCajaId,
  moneda,
  setMoneda,
  desde,
  setDesde,
  hasta,
  setHasta,
  obras,
  categorias,
  benes,
  tipo,
  setTipo,
  obraId,
  setObraId,
  categoriaId,
  setCategoriaId,
  beneficiarioId,
  setBeneficiarioId,
  q,
  setQ,
  onClose,
}: {
  cajas: Array<{ id: string; nombre: string; moneda: string }>;
  cajaId: string;
  setCajaId: (v: string) => void;
  moneda: MonedaFiltro;
  setMoneda: (v: MonedaFiltro) => void;
  desde: string;
  setDesde: (v: string) => void;
  hasta: string;
  setHasta: (v: string) => void;
  obras: Array<{ id: string; nombre: string; tipo: string }>;
  categorias: Array<{ id: string; codigo: string; nombre: string }>;
  benes: Array<{ id: string; nombre: string; tipo: string }>;
  tipo: TipoMovimiento | '';
  setTipo: (v: TipoMovimiento | '') => void;
  obraId: string;
  setObraId: (v: string) => void;
  categoriaId: string;
  setCategoriaId: (v: string) => void;
  beneficiarioId: string;
  setBeneficiarioId: (v: string) => void;
  q: string;
  setQ: (v: string) => void;
  onClose: () => void;
}) {
  const hayFiltro =
    cajaId || moneda !== 'TODAS' || tipo || obraId || categoriaId || beneficiarioId || q;
  return (
    <Dialog open onOpenChange={(v) => !v && onClose()}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>Filtros</DialogTitle>
        </DialogHeader>
        <div className="space-y-4">
          <div className="grid grid-cols-2 gap-3">
            <div className="space-y-2">
              <Label>Desde</Label>
              <Input type="date" value={desde} onChange={(e) => setDesde(e.target.value)} />
            </div>
            <div className="space-y-2">
              <Label>Hasta</Label>
              <Input type="date" value={hasta} onChange={(e) => setHasta(e.target.value)} />
            </div>
          </div>
          <div className="space-y-2">
            <Label>Caja</Label>
            <Combobox
              options={cajas.map((c) => ({ value: c.id, label: c.nombre, hint: c.moneda }))}
              value={cajaId}
              onChange={setCajaId}
              allLabel="Todas las cajas"
              searchPlaceholder="Buscar caja…"
            />
          </div>
          <div className="space-y-2">
            <Label>Moneda</Label>
            <Select value={moneda} onChange={(e) => setMoneda(e.target.value as MonedaFiltro)}>
              <option value="TODAS">Todas</option>
              <option value="ARS">ARS</option>
              <option value="USD">USD</option>
            </Select>
          </div>
          <div className="space-y-2">
            <Label>Tipo</Label>
            <Combobox
              options={[
                { value: 'INGRESO', label: 'Ingresos' },
                { value: 'EGRESO', label: 'Egresos' },
              ]}
              value={tipo}
              onChange={(v) => setTipo(v as TipoMovimiento | '')}
              allLabel="Todos los tipos"
            />
          </div>
          <div className="space-y-2">
            <Label>Obra</Label>
            <Combobox
              options={obras.map((o) => ({ value: o.id, label: o.nombre, hint: o.tipo }))}
              value={obraId}
              onChange={setObraId}
              allLabel="Todas las obras"
              searchPlaceholder="Buscar obra…"
            />
          </div>
          <div className="space-y-2">
            <Label>Categoría</Label>
            <Combobox
              options={categorias.map((c) => ({ value: c.id, label: c.nombre, hint: c.codigo }))}
              value={categoriaId}
              onChange={setCategoriaId}
              allLabel="Todas las categorías"
              searchPlaceholder="Buscar categoría…"
            />
          </div>
          <div className="space-y-2">
            <Label>Proveedor / origen</Label>
            <Combobox
              options={benes.map((b) => ({ value: b.id, label: b.nombre, hint: b.tipo }))}
              value={beneficiarioId}
              onChange={setBeneficiarioId}
              allLabel="Todos"
              searchPlaceholder="Buscar…"
            />
          </div>
          <div className="space-y-2">
            <Label>Buscar en descripción</Label>
            <Input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Texto libre…" />
          </div>
          {hayFiltro && (
            <Button
              variant="outline"
              className="w-full"
              onClick={() => {
                setCajaId('');
                setMoneda('TODAS');
                setTipo('');
                setObraId('');
                setCategoriaId('');
                setBeneficiarioId('');
                setQ('');
              }}
            >
              Limpiar todos los filtros
            </Button>
          )}
        </div>
        <DialogFooter>
          <Button onClick={onClose}>Aplicar</Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

// ======================================================================
// Sub-componentes
// ======================================================================

function MovimientoRow({
  m,
  onDetalle,
  selected,
  modoSeleccion,
  onToggleSelected,
  totalObrasActivas,
}: {
  m: Movimiento;
  onDetalle: () => void;
  selected: boolean;
  modoSeleccion: boolean;
  onToggleSelected: (e: React.MouseEvent) => void;
  totalObrasActivas: number;
}) {
  // Un movimiento es "Gasto general" cuando se imputó a (casi) TODAS las
  // obras activas — reunión Dani 26/11 v6. Margen de 1 por drift (si se
  // desactivó una obra después del movimiento, igual lo mostramos como
  // general). Si la cuenta no coincide, mostramos la lista de obras.
  const cantImputaciones = m.imputaciones?.length ?? 0;
  const esGastoGeneral =
    totalObrasActivas > 2 && cantImputaciones >= totalObrasActivas - 1;
  const obras = cantImputaciones
    ? esGastoGeneral
      ? 'Gasto general'
      : m.imputaciones!.map((i) => i.obra.nombre).join(', ')
    : // Los ingresos no llevan imputaciones: la obra va en obraIngreso.
      (m.obraIngreso?.nombre ?? null);
  const obrasTooltip = cantImputaciones
    ? m.imputaciones!.map((i) => i.obra.nombre).join(', ')
    : (m.obraIngreso?.nombre ?? undefined);
  return (
    <TableRow
      onClick={(e) => (modoSeleccion ? onToggleSelected(e) : onDetalle())}
      className={`group cursor-pointer transition-colors ${
        selected ? 'bg-primary/[0.07] hover:bg-primary/10' : 'hover:bg-muted/5'
      }`}
      aria-selected={selected}
    >
      <TableCell className="num pl-4 sm:pl-6 lg:pl-8 relative">
        {selected && <span className="absolute left-0 top-0 bottom-0 w-[3px] bg-primary" aria-hidden />}
        <div className="flex items-center gap-2">
          <CasillaSeleccion marcada={selected} visible={modoSeleccion} onClick={onToggleSelected} />
          <span>{formatearFecha(m.fecha)}</span>
        </div>
      </TableCell>
      <TableCell className="text-xs text-muted whitespace-nowrap" title={formatearFechaHora(m.createdAt)}>
        {formatearFecha(m.createdAt)}
      </TableCell>
      <TableCell className="text-xs">{m.caja?.nombre}</TableCell>
      <TableCell
        className={`num font-medium text-right pr-3 whitespace-nowrap tabular-nums ${
          m.tipo === 'INGRESO'
            ? 'text-success'
            : m.tipo === 'EGRESO'
              ? 'text-danger'
              : ''
        }`}
      >
        <span className="inline-flex items-center gap-1 justify-end">
          {m.tipo === 'EGRESO' ? (
            <ArrowDownRight className="h-3.5 w-3.5 opacity-70" aria-label="Egreso" />
          ) : m.tipo === 'INGRESO' ? (
            <ArrowUpRight className="h-3.5 w-3.5 opacity-70" aria-label="Ingreso" />
          ) : (
            <IconoTransfer className="h-3.5 w-3.5 opacity-70" aria-label={m.tipo} />
          )}
          {formatearMonto(m.monto, m.moneda)}
        </span>
      </TableCell>
      <TableCell className="text-xs max-w-[180px]">
        {obras ? (
          <span
            className={`inline-block px-2 py-0.5 rounded font-medium truncate max-w-full ${
              esGastoGeneral
                ? 'bg-accent/10 text-accent'
                : 'bg-primary/10 text-primary'
            }`}
            title={esGastoGeneral ? `Repartido entre: ${obrasTooltip}` : obrasTooltip}
          >
            {obras}
            {esGastoGeneral && (
              <span className="ml-1 opacity-60">({cantImputaciones})</span>
            )}
          </span>
        ) : (
          <span className="text-muted">—</span>
        )}
      </TableCell>
      <TableCell className="text-xs text-muted">{m.categoria?.nombre ?? '—'}</TableCell>
      <TableCell className="text-xs">{m.beneficiario?.nombre ?? '—'}</TableCell>
      <TableCell className="text-xs max-w-xs">
        {/* Si el movimiento está anulado o es una reversa, lo marco con un
            punto de color al lado de la descripción (se perdió la columna
            Estado, pero sigue siendo útil distinguirlos de un vistazo). */}
        <div className="flex items-center gap-1.5">
          {m.estado !== 'CONFIRMADO' && (
            <span
              className={`inline-block h-1.5 w-1.5 rounded-full shrink-0 ${
                m.estado === 'ANULADO' ? 'bg-danger' : 'bg-muted'
              }`}
              title={m.estado}
            />
          )}
          <div className={`truncate ${m.estado !== 'CONFIRMADO' ? 'opacity-60 line-through' : ''}`}>
            {m.descripcion ?? '—'}
          </div>
          {m.cheque && <VenceChequeChip cheque={m.cheque} />}
        </div>
      </TableCell>
    </TableRow>
  );
}

/**
 * Chip con la fecha de pago del cheque. Resalta:
 *   - rojo si el cheque está en cartera y faltan ≤ 3 días,
 *   - amarillo si faltan entre 4 y 7 días.
 * En otros estados (cobrado, debitado, etc.) o más lejos, queda discreto.
 */
function VenceChequeChip({
  cheque,
}: {
  cheque: NonNullable<Movimiento['cheque']>;
}) {
  const hoy = new Date();
  const fp = new Date(`${cheque.fechaPago}T00:00:00`);
  const dias = Math.round((fp.getTime() - hoy.getTime()) / (1000 * 60 * 60 * 24));
  const enCartera = cheque.estado === 'EN_CARTERA' || cheque.estado === 'EMITIDO';
  let cls = 'bg-muted/10 text-muted';
  let titulo = `Fecha de pago del cheque: ${formatearFecha(cheque.fechaPago)}`;
  if (enCartera && dias <= 3) {
    cls = 'bg-danger/15 text-danger border border-danger/40';
    titulo += ` — vence en ${dias} día${dias === 1 ? '' : 's'}`;
  } else if (enCartera && dias <= 7) {
    cls = 'bg-warning/15 text-warning border border-warning/40';
    titulo += ` — vence en ${dias} días`;
  }
  return (
    <span
      className={`shrink-0 text-[10px] px-1.5 py-0.5 rounded font-medium whitespace-nowrap ${cls}`}
      title={titulo}
    >
      Vence {formatearFecha(cheque.fechaPago)}
    </span>
  );
}

/**
 * Selector de caja (dropdown) + card grande con el saldo (reunión Dani
 * 26/11 v5). En v3 había tabs, pero no escalan con muchas cajas. Volvimos
 * al patrón "antes": un dropdown que abre la lista de cuentas y al elegir
 * se cambia el card grande + se filtra la tabla.
 */
function SelectorCajaConSaldo({
  cajas,
  saldos,
  cajaId,
  onCajaChange,
  onAbrirCartera,
  chequesPorVencer,
}: {
  cajas: Array<{ id: string; nombre: string; moneda: 'ARS' | 'USD' }>;
  saldos: Array<{ cajaId: string; saldo: string | number; moneda: string }>;
  cajaId: string;
  onCajaChange: (id: string) => void;
  onAbrirCartera: () => void;
  chequesPorVencer: number;
}) {
  const [abierto, setAbierto] = useState(false);
  const btnRef = useRef<HTMLButtonElement>(null);
  const portalRef = useRef<HTMLDivElement>(null);
  // Posición del dropdown en coordenadas de viewport (position: fixed).
  // Se calcula cada vez que se abre para no quedar atrapado por el
  // overflow del hero / main (bug reportado por Dani 27/11).
  const [dropdownPos, setDropdownPos] = useState<{ top: number; left: number; width: number } | null>(null);

  const toggleDropdown = () => {
    if (!abierto && btnRef.current) {
      const rect = btnRef.current.getBoundingClientRect();
      setDropdownPos({
        top: rect.bottom + 4,
        left: rect.left,
        width: Math.max(rect.width, 280),
      });
    }
    setAbierto((v) => !v);
  };

  // Cerrar al clickear afuera del botón o del dropdown.
  // (useClickOutside común no sirve porque el dropdown está en portal,
  // fuera del árbol del ref del wrapper.)
  useEffect(() => {
    if (!abierto) return;
    const onMouseDown = (e: MouseEvent) => {
      const t = e.target as Node;
      if (btnRef.current?.contains(t)) return;
      if (portalRef.current?.contains(t)) return;
      setAbierto(false);
    };
    // Si scrollea o resize mientras está abierto, cerramos para no quedar
    // con el panel flotando desalineado (versión simple sin recalcular).
    const onScrollOrResize = () => setAbierto(false);
    document.addEventListener('mousedown', onMouseDown);
    window.addEventListener('scroll', onScrollOrResize, true);
    window.addEventListener('resize', onScrollOrResize);
    return () => {
      document.removeEventListener('mousedown', onMouseDown);
      window.removeEventListener('scroll', onScrollOrResize, true);
      window.removeEventListener('resize', onScrollOrResize);
    };
  }, [abierto]);

  if (cajas.length === 0) {
    return (
      <div className="rounded-lg bg-white/[0.06] border border-white/10 p-3 text-xs text-white/60">
        No hay cajas cargadas. Creá una desde Herramientas → Cuentas.
      </div>
    );
  }

  const porCaja = new Map(saldos.map((s) => [s.cajaId, Number(s.saldo)]));
  const cajaSel = cajas.find((c) => c.id === cajaId) ?? null;

  // Para la card: si hay caja elegida, mostrar su saldo. Si es "Todas",
  // sumar por moneda (si todas son ARS → un solo card).
  let saldoAMostrar: number;
  let monedaAMostrar: 'ARS' | 'USD';
  let nombreAMostrar: string;
  if (cajaSel) {
    saldoAMostrar = porCaja.get(cajaSel.id) ?? 0;
    monedaAMostrar = cajaSel.moneda;
    nombreAMostrar = cajaSel.nombre;
  } else {
    saldoAMostrar = cajas
      .filter((c) => c.moneda === 'ARS')
      .reduce((acc, c) => acc + (porCaja.get(c.id) ?? 0), 0);
    monedaAMostrar = 'ARS';
    nombreAMostrar = 'Total — todas las cajas';
  }
  const simbolo = monedaAMostrar === 'USD' ? 'US$' : '$';
  const neg = saldoAMostrar < 0;
  const nfmt = saldoAMostrar.toLocaleString('es-AR', {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  });

  const elegir = (id: string) => {
    onCajaChange(id);
    setAbierto(false);
  };

  return (
    // Una sola fila: [selector cuenta] [saldo inline grande] [cartera cheques]
    // En mobile se apila (flex-col) para no romper.
    <div className="flex flex-row items-center gap-2 rounded-lg bg-white/[0.06] border border-white/10 px-3 py-2 backdrop-blur-sm">
      <div className="relative shrink-0">
        <button
          ref={btnRef}
          type="button"
          onClick={toggleDropdown}
          className="inline-flex items-center gap-2 rounded-md border border-white/20 bg-white/10 px-2.5 py-1.5 text-xs font-medium text-white hover:bg-white/15 transition-colors w-[44vw] max-w-[220px] sm:w-[220px]"
        >
          <Wallet className="h-3.5 w-3.5 shrink-0" />
          <span className="flex-1 text-left truncate">
            {cajaSel ? cajaSel.nombre : 'Todas las cuentas'}
          </span>
          <ChevronDown className={`h-3.5 w-3.5 shrink-0 transition-transform ${abierto ? 'rotate-180' : ''}`} />
        </button>
        {abierto &&
          dropdownPos &&
          createPortal(
            <div
              ref={portalRef}
              style={{
                position: 'fixed',
                top: dropdownPos.top,
                left: dropdownPos.left,
                minWidth: dropdownPos.width,
                zIndex: 100,
              }}
              className="rounded-md border border-border bg-card text-foreground shadow-2xl overflow-hidden"
            >
              <OpcionCaja
                activo={!cajaId}
                onClick={() => elegir('')}
                label="Todas las cuentas"
                saldo={cajas
                  .filter((c) => c.moneda === 'ARS')
                  .reduce((acc, c) => acc + (porCaja.get(c.id) ?? 0), 0)}
                moneda="ARS"
              />
              <div className="border-t border-border" />
              {cajas.map((c) => (
                <OpcionCaja
                  key={c.id}
                  activo={cajaId === c.id}
                  onClick={() => elegir(c.id)}
                  label={c.nombre}
                  saldo={porCaja.get(c.id) ?? 0}
                  moneda={c.moneda}
                />
              ))}
            </div>,
            document.body,
          )}
      </div>

      {/* Saldo inline — crece para ocupar el espacio del medio */}
      <div className="flex items-baseline gap-2 min-w-0 flex-1 px-1 sm:px-3">
        <span className="text-[10px] font-semibold uppercase tracking-widest text-white/60 shrink-0 hidden sm:inline">
          {cajaSel ? 'Saldo' : 'Total'}
        </span>
        <span className="text-xs text-white/55 shrink-0">{simbolo}</span>
        <div className={`flex-1 min-w-0 ${neg ? 'text-red-300' : 'text-white'}`}>
          <FitText className="font-bold" maxSize={20} minSize={12}>
            {nfmt}
          </FitText>
        </div>
      </div>

      <button
        type="button"
        onClick={onAbrirCartera}
        className="relative hidden sm:inline-flex items-center justify-center gap-1.5 rounded-md border border-white/20 bg-white/10 px-2.5 py-1 text-[11px] font-medium text-white hover:bg-white/20 transition-colors shrink-0"
        title={
          chequesPorVencer > 0
            ? `Cartera de cheques — ${chequesPorVencer} por vencer en 7 días`
            : 'Ver cartera de cheques con filtros por fecha'
        }
      >
        <ScrollText className="h-3 w-3" />
        Cartera de cheques
        {chequesPorVencer > 0 && (
          <span
            className="absolute -top-1 -right-1 min-w-[16px] h-[16px] px-1 rounded-full bg-danger text-white text-[9px] font-bold flex items-center justify-center shadow"
            aria-label={`${chequesPorVencer} por vencer`}
          >
            {chequesPorVencer > 99 ? '99+' : chequesPorVencer}
          </span>
        )}
      </button>
      {/* El prop `nombreAMostrar` se mantiene para accessibility pero
          ya no lo rendeamos (el nombre va en el dropdown mismo). */}
      <span className="sr-only">{nombreAMostrar}</span>
    </div>
  );
}

function OpcionCaja({
  activo,
  onClick,
  label,
  saldo,
  moneda,
}: {
  activo: boolean;
  onClick: () => void;
  label: string;
  saldo: number;
  moneda: 'ARS' | 'USD';
}) {
  const simbolo = moneda === 'USD' ? 'US$' : '$';
  const neg = saldo < 0;
  const nfmt = saldo.toLocaleString('es-AR', {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  });
  return (
    <button
      type="button"
      onClick={onClick}
      className={`w-full flex items-center justify-between gap-3 px-3 py-2 text-left transition-colors ${
        activo ? 'bg-primary/10 text-primary' : 'hover:bg-muted/10'
      }`}
    >
      <span className="text-sm font-medium truncate">{label}</span>
      <span
        className={`text-xs num shrink-0 ${neg ? 'text-danger' : 'text-muted'}`}
      >
        {simbolo} {nfmt}
      </span>
    </button>
  );
}

function NuevoMenu({
  onIngreso,
  onEgreso,
  onTransferir,
  onCambio,
  onCheque,
}: {
  onIngreso: () => void;
  onEgreso: () => void;
  onTransferir: () => void;
  onCambio: () => void;
  onCheque: () => void;
}) {
  const [open, setOpen] = useState(false);
  const ref = useRef<HTMLDivElement>(null);
  useClickOutside(ref, () => setOpen(false));

  return (
    <div ref={ref} className="relative">
      <Button size="sm" onClick={() => setOpen((v) => !v)} className="h-8 text-xs shadow-lg">
        <Plus className="h-3.5 w-3.5 mr-1" /> Nuevo <ChevronDown className="h-3 w-3 ml-1" />
      </Button>
      {open && (
        <div className="absolute right-0 top-full mt-2 w-64 bg-card border border-border rounded-lg shadow-xl z-30 overflow-hidden text-foreground">
          <MenuItem
            icon={<TrendingUp className="h-4 w-4 text-success" />}
            label="Ingreso"
            hint="Cobros, aportes, devoluciones"
            onClick={() => {
              setOpen(false);
              onIngreso();
            }}
          />
          <MenuItem
            icon={<Minus className="h-4 w-4 text-danger" />}
            label="Egreso"
            hint="Pagos, gastos, imputación a obra"
            onClick={() => {
              setOpen(false);
              onEgreso();
            }}
          />
          <MenuItem
            icon={<ArrowLeftRight className="h-4 w-4 text-primary" />}
            label="Transferencia"
            hint="Entre cajas de la misma moneda"
            onClick={() => {
              setOpen(false);
              onTransferir();
            }}
          />
          <MenuItem
            icon={<RefreshCw className="h-4 w-4 text-primary" />}
            label="Cambio USD ↔ ARS"
            hint="Con cotización pactada"
            onClick={() => {
              setOpen(false);
              onCambio();
            }}
          />
          <div className="border-t border-border" />
          <MenuItem
            icon={<ScrollText className="h-4 w-4 text-primary" />}
            label="Nuevo cheque"
            hint="Propio o de tercero"
            onClick={() => {
              setOpen(false);
              onCheque();
            }}
          />
        </div>
      )}
    </div>
  );
}

function HerramientasMenu({
  onCartera,
  onCuentas,
  onRetiroDueno,
  onRefrescar,
}: {
  onCartera: () => void;
  onCuentas: () => void;
  onRetiroDueno: () => void;
  onRefrescar: () => void;
}) {
  const [open, setOpen] = useState(false);
  const ref = useRef<HTMLDivElement>(null);
  useClickOutside(ref, () => setOpen(false));

  return (
    <div ref={ref} className="relative">
      <Button
        variant="outline"
        size="sm"
        onClick={() => setOpen((v) => !v)}
        className="h-8 text-xs bg-white/10 border-white/20 text-white hover:bg-white/20"
        aria-label="Herramientas"
      >
        <Settings2 className="h-3.5 w-3.5 sm:mr-1" />
        <span className="hidden sm:inline">Herramientas</span>
        <ChevronDown className="h-3 w-3 ml-1 hidden sm:inline" />
      </Button>
      {open && (
        <div className="absolute right-0 top-full mt-2 w-60 bg-card border border-border rounded-lg shadow-xl z-30 overflow-hidden text-foreground">
          <MenuItem
            icon={<Landmark className="h-4 w-4 text-primary" />}
            label="Cuentas"
            hint="Saldos, alta y ajustes"
            onClick={() => {
              setOpen(false);
              onCuentas();
            }}
          />
          <MenuItem
            icon={<ScrollText className="h-4 w-4 text-primary" />}
            label="Cartera de cheques"
            hint="Agrupado por vencimiento"
            onClick={() => {
              setOpen(false);
              onCartera();
            }}
          />
          <div className="border-t border-border" />
          <MenuItem
            icon={<HandCoins className="h-4 w-4 text-warning" />}
            label="Retiro de dueño"
            hint="Egreso rápido sin imputar a obra"
            onClick={() => {
              setOpen(false);
              onRetiroDueno();
            }}
          />
          <div className="border-t border-border" />
          <MenuItem
            icon={<RefreshCw className="h-4 w-4 text-primary" />}
            label="Refrescar datos"
            onClick={() => {
              setOpen(false);
              onRefrescar();
            }}
          />
        </div>
      )}
    </div>
  );
}

function MenuItem({
  icon,
  label,
  hint,
  onClick,
}: {
  icon: React.ReactNode;
  label: string;
  hint?: string;
  onClick: () => void;
}) {
  return (
    <button
      onClick={onClick}
      className="w-full text-left px-3 py-2.5 hover:bg-muted/10 transition flex items-start gap-3"
    >
      <span className="mt-0.5">{icon}</span>
      <span className="flex-1">
        <span className="text-sm font-medium block">{label}</span>
        {hint && <span className="text-xs text-muted">{hint}</span>}
      </span>
    </button>
  );
}

function useClickOutside(ref: React.RefObject<HTMLElement | null>, onOutside: () => void) {
  useEffect(() => {
    const handler = (e: MouseEvent) => {
      if (ref.current && !ref.current.contains(e.target as Node)) onOutside();
    };
    document.addEventListener('mousedown', handler);
    return () => document.removeEventListener('mousedown', handler);
  }, [ref, onOutside]);
}

