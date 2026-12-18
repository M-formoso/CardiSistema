import { useEffect, useMemo, useRef, useState } from 'react';
import { useMutation, useQueries, useQuery, useQueryClient } from '@tanstack/react-query';
import { useNavigate } from 'react-router-dom';
import { toast } from 'sonner';
import { Loader2, Plus, ChevronRight, Search, Check, X, Trash2, Pencil } from 'lucide-react';
import { ActualizarJornalDialog } from '@/pages/empleados/ActualizarJornalDialog';
import { Iniciales } from '@/components/ui/menu-acciones';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { MoneyInput } from '@/components/ui/money-input';
import { Label } from '@/components/ui/label';
import { Badge } from '@/components/ui/badge';
import { Combobox } from '@/components/ui/combobox';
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
  liquidacionesService,
  type EstadoLiquidacion,
  type ConceptoInput,
} from '@/services/liquidacionesService';
import { empleadosService, type Empleado } from '@/services/empleadosService';
import { categoriasService } from '@/services/categoriasService';
import { obrasService } from '@/services/obrasService';
import { prestamosEmpleadosService } from '@/services/prestamosEmpleadosService';
import { calcularSubtotalLiquidacionEmpleado, formatearFechaContable, hoyContable, lunesDeSemana, sumarDias } from '@cardi/shared';
import { formatearFecha, formatearMonto } from '@/lib/formatters';
import { usePagination } from '@/lib/usePagination';
import { Pagination } from '@/components/ui/pagination';

const ESTADO_VARIANTE: Record<EstadoLiquidacion, 'default' | 'success' | 'warning' | 'muted'> = {
  BORRADOR: 'muted',
  APROBADA: 'warning',
  PAGADA_PARCIAL: 'warning',
  PAGADA: 'success',
  CERRADA: 'success', // obsoleto, se muestra igual que Pagada
};

const ESTADO_LABEL: Record<EstadoLiquidacion, string> = {
  BORRADOR: 'Borrador',
  APROBADA: 'Aprobada',
  PAGADA_PARCIAL: 'Pagada parcial',
  PAGADA: 'Pagada',
  CERRADA: 'Pagada', // obsoleto, coalesce para datos viejos
};

/**
 * Sección Certificaciones — flujo principal para pagarle a la gente.
 * Internamente son LiquidacionesSemanales: una obra + una semana + varios
 * recibos (uno por empleado). Al crear, se arman los recibos con jornal
 * autocargado del legajo de cada empleado × días trabajados.
 */
export function CertificacionesPage() {
  const qc = useQueryClient();
  const [open, setOpen] = useState(false);
  const [filtroObra, setFiltroObra] = useState('');
  const [filtroEstado, setFiltroEstado] = useState<EstadoLiquidacion | ''>('');
  const [filtroBeneficiario, setFiltroBeneficiario] = useState('');
  const [soloPendientes, setSoloPendientes] = useState(false);
  const nav = useNavigate();

  const { data: obras = [] } = useQuery({
    queryKey: ['obras', { activo: true }],
    queryFn: () => obrasService.list({ activo: true }),
  });
  // C8 (acta 2026-12-10): "todas las de Leo". Buscador por empleado/contratista.
  const { data: empleadosFiltro = [] } = useQuery({
    queryKey: ['empleados', { activo: true }],
    queryFn: () => empleadosService.list({ activo: true }),
  });

  const { data: listRaw = [], isLoading } = useQuery({
    queryKey: ['certificaciones', { filtroObra, filtroEstado, filtroBeneficiario }],
    queryFn: () =>
      liquidacionesService.list({
        obraId: filtroObra || undefined,
        estado: filtroEstado || undefined,
        beneficiarioId: filtroBeneficiario || undefined,
      }),
  });
  const saldoDe = (l: { totalAPagar: string; totalPagado: string }) =>
    Number(l.totalAPagar) - Number(l.totalPagado);
  const conSaldo = useMemo(() => listRaw.filter((l) => saldoDe(l) > 0.005), [listRaw]);
  const totalPendiente = conSaldo.reduce((a, l) => a + saldoDe(l), 0);
  const visibles = soloPendientes ? conSaldo : listRaw;
  const { paginados: list, total, page, pageSize, setPage, setPageSize } =
    usePagination(visibles, 25);

  const obrasOpts = useMemo(
    () => obras.map((o) => ({ value: o.id, label: o.nombre })),
    [obras],
  );
  const beneficiariosOpts = useMemo(
    () => empleadosFiltro.map((e) => ({ value: e.id, label: e.nombre })),
    [empleadosFiltro],
  );

  return (
    <div className="space-y-4">
      <div className="flex items-center justify-between flex-wrap gap-2">
        <div>
          <h1 className="text-2xl font-bold tracking-tight">Certificaciones</h1>
          <p className="text-sm text-muted">
            Pagos por obra y semana. Elegís los empleados que trabajaron, cargás los días, el
            sistema calcula el total y genera el recibo imprimible.
          </p>
        </div>
        <Button onClick={() => setOpen(true)}>
          <Plus className="h-4 w-4 mr-1" />
          Nueva certificación
        </Button>
      </div>

      <div className="flex items-center gap-3 flex-wrap">
        <div className="inline-flex rounded-md border border-border bg-card p-0.5" role="tablist">
          {[
            { v: false, label: 'Todas', n: listRaw.length },
            { v: true, label: 'Con saldo pendiente', n: conSaldo.length },
          ].map((o) => (
            <button
              key={o.label}
              type="button"
              role="tab"
              aria-selected={soloPendientes === o.v}
              onClick={() => setSoloPendientes(o.v)}
              className={`px-3 py-1.5 rounded text-sm transition-colors ${
                soloPendientes === o.v
                  ? 'bg-primary text-primary-foreground'
                  : 'text-muted hover:text-foreground'
              }`}
            >
              {o.label} <span className="num opacity-70">({o.n})</span>
            </button>
          ))}
        </div>
        {totalPendiente > 0 && (
          <div className="text-sm text-muted">
            Falta pagar{' '}
            <span className="num font-semibold text-warning">
              {formatearMonto(totalPendiente, 'ARS')}
            </span>{' '}
            en {conSaldo.length} certificaci{conSaldo.length === 1 ? 'ón' : 'ones'}
          </div>
        )}
      </div>

      <div className="grid grid-cols-1 md:grid-cols-3 gap-2 max-w-3xl">
        <Combobox
          options={obrasOpts}
          value={filtroObra}
          onChange={setFiltroObra}
          allLabel="Todas las obras"
          placeholder="Todas las obras"
        />
        <Combobox
          options={(
            ['BORRADOR', 'APROBADA', 'PAGADA_PARCIAL', 'PAGADA'] as EstadoLiquidacion[]
          ).map((e) => ({
            value: e,
            label: ESTADO_LABEL[e],
          }))}
          value={filtroEstado}
          onChange={(v) => setFiltroEstado(v as EstadoLiquidacion | '')}
          allLabel="Todos los estados"
          placeholder="Todos los estados"
        />
        <Combobox
          options={beneficiariosOpts}
          value={filtroBeneficiario}
          onChange={setFiltroBeneficiario}
          allLabel="Todas las personas"
          placeholder="Buscar por persona…"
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
              <TableHead>Semana</TableHead>
              <TableHead>Obra</TableHead>
              <TableHead>Estado</TableHead>
              <TableHead className="text-center">Personas</TableHead>
              <TableHead className="text-right">Total</TableHead>
              <TableHead className="w-[220px]">Pagado</TableHead>
              <TableHead className="text-right">Saldo</TableHead>
              <TableHead className="w-8"></TableHead>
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
                <TableCell colSpan={8} className="text-center text-muted py-10">
                  {soloPendientes && listRaw.length > 0 ? (
                    <p>No hay certificaciones con saldo pendiente.</p>
                  ) : (
                    <>
                      <p className="mb-2">Sin certificaciones todavía.</p>
                      <p className="text-xs">Tocá "Nueva certificación" para armar la primera.</p>
                    </>
                  )}
                </TableCell>
              </TableRow>
            )}
            {list.map((l) => {
              const saldo = saldoDe(l);
              const tot = Number(l.totalAPagar);
              const pct = tot > 0 ? Math.min(100, (Number(l.totalPagado) / tot) * 100) : 0;
              return (
                <TableRow
                  key={l.id}
                  className="group cursor-pointer hover:bg-muted/5"
                  onClick={() => nav(`/liquidaciones/${l.id}`)}
                >
                  <TableCell>
                    <div className="font-medium whitespace-nowrap">
                      {formatearFechaContable(l.semanaInicio, false)} al {formatearFechaContable(l.semanaFin)}
                    </div>
                  </TableCell>
                  <TableCell>{l.obra?.nombre ?? '—'}</TableCell>
                  <TableCell>
                    <Badge variant={ESTADO_VARIANTE[l.estado]}>{ESTADO_LABEL[l.estado]}</Badge>
                  </TableCell>
                  <TableCell className="text-center">{l._count?.items ?? 0}</TableCell>
                  <TableCell className="num text-right font-medium">
                    {formatearMonto(l.totalAPagar, 'ARS')}
                  </TableCell>
                  <TableCell>
                    <div className="flex items-center gap-2">
                      <div
                        className="h-1.5 flex-1 rounded-full bg-muted/15 overflow-hidden"
                        role="progressbar"
                        aria-valuenow={Math.round(pct)}
                        aria-valuemin={0}
                        aria-valuemax={100}
                        aria-label="Porcentaje pagado"
                      >
                        <div
                          className={`h-full rounded-full ${pct >= 99.99 ? 'bg-success' : 'bg-primary'}`}
                          style={{ width: `${pct}%` }}
                        />
                      </div>
                      <span className="num text-xs text-muted whitespace-nowrap w-[92px] text-right">
                        {formatearMonto(l.totalPagado, 'ARS')}
                      </span>
                    </div>
                  </TableCell>
                  <TableCell className="num text-right whitespace-nowrap">
                    {saldo > 0.005 ? (
                      <span className="text-warning font-medium">{formatearMonto(saldo, 'ARS')}</span>
                    ) : saldo < -0.005 ? (
                      <span className="text-success">A favor {formatearMonto(Math.abs(saldo), 'ARS')}</span>
                    ) : (
                      <span className="inline-flex items-center gap-1 text-success text-xs">
                        <Check className="h-3.5 w-3.5" /> Saldada
                      </span>
                    )}
                  </TableCell>
                  <TableCell>
                    <ChevronRight className="h-4 w-4 text-muted opacity-40 group-hover:opacity-100 transition-opacity" />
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
        <NuevaCertificacionWizard
          obras={obras}
          onClose={() => setOpen(false)}
          onCreated={() => {
            qc.invalidateQueries({ queryKey: ['certificaciones'] });
            setOpen(false);
          }}
        />
      )}
    </div>
  );
}

/* ================================================================
   Wizard "Nueva certificación"
   - Elegís obra + semana + empleados
   - Por cada empleado: días trabajados, hs extra, descripción
   - Subtotal por empleado se calcula automático (jornal × días + hs × valorHE)
   - Total general en vivo
   - Al crear: liquidación aprobada con recibos listos para pagar / imprimir
   ================================================================ */

/** Línea de pago "por tanto" para un empleado-subcontratista en una obra
 * distinta. Se guarda como concepto CERTIFICACION con obraId + descripción. */
type LineaPorTanto = { obraId: string; monto: string; descripcion: string };

/** Viático o bono/extra por persona. obraId opcional: si falta, usa la
 *  obra principal de la certificación. Varias líneas permiten repartir
 *  entre obras cuando es subcontratista multi-obra (reunión Dani 2/12). */
type LineaExtra = {
  obraId: string;
  monto: string;
  descripcion: string;
  categoriaId?: string;
};

/** Línea de boleto para el wizard: cantidad × valor unitario = monto.
 *  Reunión Dani 3/12. Estructura similar a Jornal (cant × valor).
 *  `cantidadTocada`: si el usuario editó manualmente la cantidad, no se
 *  auto-sincroniza con los días del empleado. */
type LineaBoleto = {
  obraId: string;
  cantidad: string; // ej: 6 boletos
  valorUnitario: string; // ej: 5000 por boleto
  descripcion: string;
  cantidadTocada?: boolean;
};

/** Días de viaje: cantidad × jornal de la zona. `zona` es el nombre del
 *  jornal por zona del empleado ('' = valor cargado a mano). El valor se
 *  precarga con el de la zona y se puede cambiar. */
type LineaViaje = {
  zona: string;
  cantidad: string;
  valorUnitario: string;
  /** Horas extra hechas en el viaje, al valor de hora extra de la zona. */
  horasExtra: string;
  valorHoraExtra: string;
  descripcion: string;
};

type ZonaEmpleado = { nombre: string; monto: number; valorHoraExtra: number };

/** Historial de valores unitarios de boleto usados — persistido en el
 *  navegador. Se muestra al enfocar el campo "valor por unidad" para elegir
 *  rápido un precio ya usado. Reunión Dani 3/12. Guardamos como array de
 *  strings (raw sin decimales) ordenado por recencia; máx 8 entradas únicas.
 *  Backward-compat: si existe la clave vieja `cardi.boletos.valorDefault`,
 *  se levanta como primer elemento del historial. */
const LS_BOLETO_HISTORIAL = 'cardi.boletos.valoresHistorial';
const LS_BOLETO_VALOR_DEFAULT_OLD = 'cardi.boletos.valorDefault';
const BOLETO_HISTORIAL_MAX = 8;

function leerHistorialBoletos(): string[] {
  if (typeof window === 'undefined') return [];
  try {
    const raw = window.localStorage.getItem(LS_BOLETO_HISTORIAL);
    if (raw) {
      const parsed = JSON.parse(raw);
      if (Array.isArray(parsed)) return parsed.filter((v) => typeof v === 'string' && v);
    }
  } catch {
    // ignorar JSON inválido
  }
  // Migración desde la clave vieja (single value)
  const viejo = window.localStorage.getItem(LS_BOLETO_VALOR_DEFAULT_OLD);
  return viejo ? [viejo] : [];
}

function agregarAlHistorialBoletos(valor: string) {
  if (typeof window === 'undefined') return;
  if (!valor || Number(valor) <= 0) return;
  const actual = leerHistorialBoletos().filter((v) => v !== valor);
  const nuevo = [valor, ...actual].slice(0, BOLETO_HISTORIAL_MAX);
  window.localStorage.setItem(LS_BOLETO_HISTORIAL, JSON.stringify(nuevo));
}

function leerValorBoletoDefault(): string {
  return leerHistorialBoletos()[0] ?? '';
}

/** Préstamo nuevo a entregar en la misma cert (opcional por empleado). */
type PrestamoNuevo = { monto: string; cuotas: string };

type EmpleadoCargado = {
  empleadoId: string;
  nombre: string;
  jornal: number;
  valorHoraExtra: number;
  /** Jornales por zona del empleado (ej. "Interior"): precargan el valor
   *  del cargo "Viaje". Se hidratan al seleccionarlo. */
  zonasDisponibles: ZonaEmpleado[];
  dias: string;
  horasExtras: string;
  descripcion: string;
  lineasPorTanto: LineaPorTanto[];
  viaticos: LineaExtra[];
  bonos: LineaExtra[];
  boletos: LineaBoleto[];
  viajes: LineaViaje[];
  prestamoNuevo: PrestamoNuevo | null;
  /** prestamoId → monto a aplicar esta semana. Vacío/0 = no aplicar. */
  aplicacionesPrestamo: Record<string, string>;
};

function NuevaCertificacionWizard({
  obras,
  onClose,
  onCreated,
}: {
  obras: Array<{ id: string; nombre: string }>;
  onClose: () => void;
  onCreated: () => void;
}) {
  const nav = useNavigate();
  const qc = useQueryClient();
  const [modoSubcontratista, setModoSubcontratista] = useState(false);
  const [obraId, setObraId] = useState('');
  const [semanaInicio, setSemanaInicio] = useState(() => lunesDeSemana(hoyContable()));
  // Reunión Dani 2/12: por defecto la semana termina el VIERNES (día 4
  // contando desde lunes=0), no el domingo. En obra la semana laboral es
  // de lunes a viernes.
  const [semanaFin, setSemanaFin] = useState(() => sumarDias(lunesDeSemana(hoyContable()), 4));
  const [seleccionados, setSeleccionados] = useState<EmpleadoCargado[]>([]);
  // F1 (reunión Marcelo 2026-12-17): editar jornal del operario desde el
  // propio wizard, sin salir a la ficha del empleado.
  const [editarJornalDe, setEditarJornalDe] = useState<EmpleadoCargado | null>(null);
  const [busqueda, setBusqueda] = useState('');

  const { data: empleados = [] } = useQuery({
    queryKey: ['empleados', { activo: true }],
    queryFn: () => empleadosService.list({ activo: true }),
  });

  const empleadosFiltrados = useMemo(() => {
    const q = busqueda.trim().toLowerCase();
    if (!q) return empleados;
    return empleados.filter(
      (e) =>
        e.nombre.toLowerCase().includes(q) ||
        (e.legajo?.categoria?.nombre?.toLowerCase().includes(q) ?? false) ||
        (e.legajo?.empresa?.nombre?.toLowerCase().includes(q) ?? false),
    );
  }, [empleados, busqueda]);

  // Préstamos vigentes por empleado — una query por cada seleccionado.
  const prestamosQueries = useQueries({
    queries: seleccionados.map((s) => ({
      queryKey: ['prestamos', 'vigentes', s.empleadoId],
      queryFn: () => prestamosEmpleadosService.vigentesDe(s.empleadoId),
      enabled: !!s.empleadoId,
    })),
  });
  const prestamosPorEmpleado = useMemo(() => {
    const map: Record<string, Awaited<ReturnType<typeof prestamosEmpleadosService.vigentesDe>>> = {};
    seleccionados.forEach((s, i) => {
      map[s.empleadoId] = prestamosQueries[i]?.data ?? [];
    });
    return map;
  }, [seleccionados, prestamosQueries]);

  // Subtotal por empleado. Se usa en la vista previa del detalle (línea
  // por línea) y en el total general — así no pueden volver a diferir.
  // Ver A2 del acta 2026-12-10.
  const subtotalDe = (e: EmpleadoCargado) =>
    calcularSubtotalLiquidacionEmpleado({
      dias: e.dias || '0',
      jornal: e.jornal,
      horasExtras: e.horasExtras || '0',
      valorHoraExtra: e.valorHoraExtra,
      porTanto: e.lineasPorTanto.map((l) => ({ monto: l.monto || '0' })),
      viaticos: e.viaticos.map((l) => ({ monto: l.monto || '0' })),
      bonos: e.bonos.map((l) => ({ monto: l.monto || '0' })),
      boletos: e.boletos.map((l) => ({
        cantidad: l.cantidad || '0',
        valorUnitario: l.valorUnitario || '0',
      })),
      viajes: e.viajes.flatMap((l) => [
        { cantidad: l.cantidad || '0', valorUnitario: l.valorUnitario || '0' },
        { cantidad: l.horasExtra || '0', valorUnitario: l.valorHoraExtra || '0' },
      ]),
      prestamoEntregado: e.prestamoNuevo?.monto ?? '0',
      aplicacionesPrestamo: Object.values(e.aplicacionesPrestamo).map((v) => ({
        monto: v || '0',
      })),
    }).toNumber();

  const total = useMemo(
    () => seleccionados.reduce((acc, e) => acc + subtotalDe(e), 0),
    [seleccionados],
  );

  const obrasOpts = useMemo(
    () => obras.map((o) => ({ value: o.id, label: o.nombre })),
    [obras],
  );

  const toggleEmpleado = (emp: Pick<Empleado, 'id' | 'nombre' | 'legajo'>) => {
    const esta = seleccionados.find((s) => s.empleadoId === emp.id);
    if (esta) {
      setSeleccionados((prev) => prev.filter((s) => s.empleadoId !== emp.id));
    } else {
      // Hidratar zonas disponibles (reunión Marcelo 2026-12-17).
      // Si el empleado tiene jornales por zona, el usuario podrá elegir cuál
      // usar desde el selector del paso 3.
      const zonas = (emp.legajo?.jornalesZona ?? []).map((z) => ({
        nombre: z.nombre,
        monto: Number(z.monto),
        valorHoraExtra: Number(z.valorHoraExtra ?? Number(z.monto) / 8),
      }));
      setSeleccionados((prev) => [
        ...prev,
        {
          empleadoId: emp.id,
          nombre: emp.nombre,
          jornal: Number(emp.legajo?.jornal ?? 0),
          valorHoraExtra: Number(emp.legajo?.valorHoraExtra ?? 0),
          zonasDisponibles: zonas,
          dias: '',
          horasExtras: '',
          descripcion: '',
          lineasPorTanto: [],
          viaticos: [],
          bonos: [],
          boletos: [],
          viajes: [],
          prestamoNuevo: null,
          aplicacionesPrestamo: {},
        },
      ]);
    }
  };

  const actualizarEmpleado = (empleadoId: string, patch: Partial<EmpleadoCargado>) => {
    setSeleccionados((prev) =>
      prev.map((s) => (s.empleadoId === empleadoId ? { ...s, ...patch } : s)),
    );
  };

  const quitarEmpleado = (empleadoId: string) =>
    setSeleccionados((prev) => prev.filter((s) => s.empleadoId !== empleadoId));

  const crear = useMutation({
    mutationFn: async () => {
      if (!obraId) throw new Error('Elegí una obra');
      if (seleccionados.length === 0) throw new Error('Elegí al menos un empleado');
      // Validar que cada persona tenga algo que cobrar: días, horas extras
      // o al menos una línea por tanto válida.
      const sinPago = seleccionados.filter((s) => {
        const d = Number(s.dias) || 0;
        const h = Number(s.horasExtras) || 0;
        const porTantoValidas = s.lineasPorTanto.filter(
          (l) => l.obraId && Number(l.monto) > 0,
        );
        const viatValidos = s.viaticos.filter((l) => Number(l.monto) > 0);
        const bonosValidos = s.bonos.filter((l) => Number(l.monto) > 0);
        const boletosValidos = s.boletos.filter(
          (l) => Number(l.cantidad) > 0 && Number(l.valorUnitario) > 0,
        );
        const viajesValidos = s.viajes.filter(
          (l) =>
            (Number(l.cantidad) > 0 && Number(l.valorUnitario) > 0) ||
            (Number(l.horasExtra) > 0 && Number(l.valorHoraExtra) > 0),
        );
        const prestamoEntr = Number(s.prestamoNuevo?.monto) || 0;
        return (
          d <= 0 &&
          h <= 0 &&
          porTantoValidas.length === 0 &&
          viatValidos.length === 0 &&
          bonosValidos.length === 0 &&
          boletosValidos.length === 0 &&
          viajesValidos.length === 0 &&
          prestamoEntr <= 0
        );
      });
      if (sinPago.length > 0) {
        throw new Error(
          `Cargá días, horas, viajes, líneas por tanto, viáticos, bonos, boletos o un préstamo para: ${sinPago.map((s) => s.nombre).join(', ')}`,
        );
      }
      // Validar que las líneas por tanto con monto tengan obra
      for (const s of seleccionados) {
        for (const l of s.lineasPorTanto) {
          const m = Number(l.monto) || 0;
          if (m > 0 && !l.obraId) {
            throw new Error(`Falta obra en una línea por tanto de ${s.nombre}`);
          }
        }
        if (s.prestamoNuevo) {
          const m = Number(s.prestamoNuevo.monto) || 0;
          const cu = Number(s.prestamoNuevo.cuotas) || 0;
          if (m > 0 && cu <= 0) {
            throw new Error(`Préstamo de ${s.nombre}: cargá la cantidad de cuotas`);
          }
        }
        // A3 (acta 2026-12-10): bloquear días con jornal $0 — caso Gallardo Pablo.
        const dias = Number(s.dias) || 0;
        if (dias > 0 && (!s.jornal || s.jornal <= 0)) {
          throw new Error(
            `${s.nombre}: tiene ${dias} día${dias === 1 ? '' : 's'} cargado${dias === 1 ? '' : 's'} pero el jornal es $0. Configurá el jornal del empleado antes de certificar.`,
          );
        }
        const hs = Number(s.horasExtras) || 0;
        if (hs > 0 && (!s.valorHoraExtra || s.valorHoraExtra <= 0)) {
          throw new Error(
            `${s.nombre}: tiene ${hs} hora${hs === 1 ? '' : 's'} extra pero el valor de la hora extra es $0. Configurá el jornal del empleado antes de certificar.`,
          );
        }
      }

      const liq = await liquidacionesService.create({
        semanaInicio,
        semanaFin,
        obraId,
      });
      for (const s of seleccionados) {
        const conceptos: ConceptoInput[] = [];
        const dias = Number(s.dias) || 0;
        const hs = Number(s.horasExtras) || 0;
        if (dias > 0) {
          conceptos.push({
            tipo: 'JORNAL',
            descripcion: `${dias} jornal${dias === 1 ? '' : 'es'} de la semana`,
            cantidad: dias,
            valorUnitario: s.jornal,
            monto: dias * s.jornal,
          });
        }
        if (hs > 0) {
          conceptos.push({
            tipo: 'HORAS_EXTRA',
            descripcion: `${hs} hora${hs === 1 ? '' : 's'} extra`,
            cantidad: hs,
            valorUnitario: s.valorHoraExtra,
            monto: hs * s.valorHoraExtra,
          });
        }
        // Líneas por tanto → conceptos CERTIFICACION imputados a la obra de
        // cada línea. El service de liquidaciones reparte el egreso final por
        // obra según obraId de los conceptos (ya está preparado).
        for (const l of s.lineasPorTanto) {
          const m = Number(l.monto) || 0;
          if (m > 0 && l.obraId) {
            conceptos.push({
              tipo: 'CERTIFICACION',
              descripcion: l.descripcion.trim() || 'Trabajo por tanto',
              obraId: l.obraId,
              monto: m,
            });
          }
        }
        // Viáticos → VIATICO. obraId opcional: si falta, usa la obra principal
        // de la cert. categoriaId opcional (ej: pasajes, almuerzo). Reunión 2/12 + 3/12.
        for (const l of s.viaticos) {
          const m = Number(l.monto) || 0;
          if (m > 0) {
            conceptos.push({
              tipo: 'VIATICO',
              descripcion: l.descripcion.trim() || 'Viáticos',
              obraId: l.obraId || undefined,
              categoriaId: l.categoriaId || undefined,
              monto: m,
            });
          }
        }
        // Bonos / extras → BONO. Ej. bono navideño, pago extraordinario.
        for (const l of s.bonos) {
          const m = Number(l.monto) || 0;
          if (m > 0) {
            conceptos.push({
              tipo: 'BONO',
              descripcion: l.descripcion.trim() || 'Bono / extra',
              obraId: l.obraId || undefined,
              categoriaId: l.categoriaId || undefined,
              monto: m,
            });
          }
        }
        // Boletos → BOLETO con cantidad × valorUnitario. Reunión Dani 3/12.
        for (const l of s.boletos) {
          const cant = Number(l.cantidad) || 0;
          const vu = Number(l.valorUnitario) || 0;
          const m = cant * vu;
          if (m > 0) {
            conceptos.push({
              tipo: 'BOLETO',
              descripcion:
                l.descripcion.trim() || `${cant} boleto${cant === 1 ? '' : 's'}`,
              obraId: l.obraId || undefined,
              cantidad: cant,
              valorUnitario: vu,
              monto: m,
            });
          }
        }
        // Viajes → JORNAL_ESPECIAL con cantidad × jornal de la zona.
        for (const l of s.viajes) {
          const cant = Number(l.cantidad) || 0;
          const vu = Number(l.valorUnitario) || 0;
          if (cant > 0 && vu > 0) {
            const base = `Viaje${l.zona ? ` (${l.zona})` : ''}: ${cant} día${cant === 1 ? '' : 's'}`;
            conceptos.push({
              tipo: 'JORNAL_ESPECIAL',
              descripcion: l.descripcion.trim() ? `${base} · ${l.descripcion.trim()}` : base,
              cantidad: cant,
              valorUnitario: vu,
              monto: cant * vu,
            });
          }
          // Horas extra del viaje → HORAS_EXTRA al valor de hora extra de la zona.
          const hs = Number(l.horasExtra) || 0;
          const vhe = Number(l.valorHoraExtra) || 0;
          if (hs > 0 && vhe > 0) {
            conceptos.push({
              tipo: 'HORAS_EXTRA',
              descripcion: `Viaje${l.zona ? ` (${l.zona})` : ''}: ${hs} hora${hs === 1 ? '' : 's'} extra`,
              cantidad: hs,
              valorUnitario: vhe,
              monto: hs * vhe,
            });
          }
        }
        // Préstamo nuevo → PRESTAMO_ENTREGADO (suma al bruto, crea el préstamo
        // en backend). cantidadCuotas se guarda en el modelo del préstamo.
        if (s.prestamoNuevo) {
          const m = Number(s.prestamoNuevo.monto) || 0;
          const cu = Number(s.prestamoNuevo.cuotas) || 0;
          if (m > 0 && cu > 0) {
            conceptos.push({
              tipo: 'PRESTAMO_ENTREGADO',
              descripcion: `Préstamo en ${cu} cuota${cu === 1 ? '' : 's'}`,
              monto: m,
              cantidadCuotas: cu,
            });
          }
        }
        // Aplicaciones de préstamos vigentes → PRESTAMO_APLICACION (resta).
        for (const [prestamoId, montoStr] of Object.entries(s.aplicacionesPrestamo)) {
          const m = Number(montoStr) || 0;
          if (m > 0) {
            conceptos.push({
              tipo: 'PRESTAMO_APLICACION',
              descripcion: 'Cuota de préstamo',
              monto: m,
              prestamoId,
            });
          }
        }
        if (s.descripcion.trim()) {
          conceptos.push({
            tipo: 'NOTA_SALDO',
            descripcion: s.descripcion.trim(),
            monto: 0,
          });
        }
        await liquidacionesService.upsertItem(liq.id, {
          beneficiarioId: s.empleadoId,
          nombreLibre: s.nombre,
          conceptos,
        });
      }
      await liquidacionesService.cambiarEstado(liq.id, 'APROBADA');
      return liq;
    },
    onSuccess: (liq) => {
      toast.success(
        `Certificación creada · ${seleccionados.length} persona(s) · Total ${formatearMonto(total, 'ARS')}`,
      );
      onCreated();
      nav(`/liquidaciones/${liq.id}`);
    },
    onError: (e) => {
      toast.error(
        (e as { response?: { data?: { message?: string } } }).response?.data?.message ??
          (e as Error).message ??
          'No se pudo crear',
      );
    },
  });

  const obraNombre = obras.find((o) => o.id === obraId)?.nombre;
  const lunesDe = (offsetSemanas: number) =>
    sumarDias(lunesDeSemana(hoyContable()), offsetSemanas * 7);
  const fijarSemana = (offsetSemanas: number) => {
    const lunes = lunesDe(offsetSemanas);
    setSemanaInicio(lunes);
    setSemanaFin(sumarDias(lunes, 4));
  };
  const semanaActual = (offset: number) => lunesDe(offset) === semanaInicio;

  return (
    <Dialog open onOpenChange={(v) => !v && onClose()}>
      {/* Ventana ancha a pantalla casi completa: a la izquierda obra, semana y
          personas; a la derecha el detalle de cada una. El total y el botón
          de crear quedan siempre a la vista abajo. */}
      <DialogContent className="max-w-6xl w-[96vw] h-[94vh] max-h-[94vh] p-0 gap-0 flex flex-col overflow-hidden">
        <DialogHeader className="px-5 sm:px-6 pt-5 pb-3 border-b border-border shrink-0 pr-12">
          <DialogTitle>Nueva certificación</DialogTitle>
          <DialogDescription>
            Elegí la obra, la semana y las personas. El monto sale del jornal de cada una por los
            días trabajados.
          </DialogDescription>
        </DialogHeader>

        <div className="flex-1 min-h-0 overflow-y-auto md:overflow-hidden md:grid md:grid-cols-[minmax(300px,360px)_1fr]">
          {/* ===== Columna izquierda ===== */}
          <aside className="md:border-r border-border md:overflow-y-auto md:flex md:flex-col p-4 sm:p-5 space-y-5">
          {/* 0. Modo (afecta la UI del paso 3) */}
          <section className="rounded-md border border-border bg-muted/5 p-3">
            <Label className="text-xs uppercase tracking-wide text-muted mb-2 block">
              Modo
            </Label>
            <div className="flex flex-wrap gap-2">
              <button
                type="button"
                onClick={() => setModoSubcontratista(false)}
                className={`px-3 py-1.5 rounded-md text-sm border transition-colors ${
                  !modoSubcontratista
                    ? 'bg-primary text-primary-foreground border-primary'
                    : 'border-border hover:bg-muted/5'
                }`}
              >
                Normal
              </button>
              <button
                type="button"
                onClick={() => setModoSubcontratista(true)}
                className={`px-3 py-1.5 rounded-md text-sm border transition-colors ${
                  modoSubcontratista
                    ? 'bg-primary text-primary-foreground border-primary'
                    : 'border-border hover:bg-muted/5'
                }`}
              >
                Subcontratista (por tanto)
              </button>
            </div>
            <p className="text-xs text-muted mt-2">
              {modoSubcontratista
                ? 'Además de los jornales/horas, podés agregar líneas "por tanto" a cada persona (monto + obra + descripción). Útil para empleados que también cobran como subcontratistas en otras obras.'
                : 'Solo jornales y horas extras en la obra elegida abajo.'}
            </p>
          </section>

            <section className="space-y-3">
              <h3 className="text-sm font-semibold">1. Obra y semana</h3>
              <div className="space-y-1.5">
                <Label>Obra / proyecto *</Label>
                <Combobox
                  options={obrasOpts}
                  value={obraId}
                  onChange={setObraId}
                  placeholder="Elegí obra…"
                />
              </div>
              <div className="flex gap-1.5">
                {[
                  { off: 0, label: 'Esta semana' },
                  { off: -1, label: 'Semana pasada' },
                ].map((o) => (
                  <button
                    key={o.off}
                    type="button"
                    onClick={() => fijarSemana(o.off)}
                    className={`px-2.5 py-1 rounded-full border text-xs transition-colors ${
                      semanaActual(o.off)
                        ? 'bg-primary text-primary-foreground border-primary'
                        : 'border-border hover:border-primary/60'
                    }`}
                  >
                    {o.label}
                  </button>
                ))}
              </div>
              <div className="grid grid-cols-2 gap-2">
                <div className="space-y-1.5">
                  <Label>Desde *</Label>
                  <Input
                    type="date"
                    value={semanaInicio}
                    onChange={(e) => setSemanaInicio(e.target.value)}
                  />
                </div>
                <div className="space-y-1.5">
                  <Label>Hasta *</Label>
                  <Input
                    type="date"
                    value={semanaFin}
                    onChange={(e) => setSemanaFin(e.target.value)}
                  />
                </div>
              </div>
            </section>

            <section className="space-y-3 md:flex-1 md:min-h-0 md:flex md:flex-col">
              <h3 className="text-sm font-semibold">
                2. Personas{' '}
                <span className="text-muted font-normal">
                  ({seleccionados.length} elegida{seleccionados.length === 1 ? '' : 's'})
                </span>
              </h3>
            <div className="border border-border rounded-md md:flex-1 md:min-h-[200px] md:flex md:flex-col md:overflow-hidden">
              <div className="relative border-b border-border">
                <Search className="h-4 w-4 absolute left-3 top-1/2 -translate-y-1/2 text-muted" />
                <input
                  type="text"
                  value={busqueda}
                  onChange={(e) => setBusqueda(e.target.value)}
                  placeholder="Buscar por nombre, categoría o empresa…"
                  className="w-full pl-10 pr-3 py-2.5 text-sm bg-transparent focus:outline-none"
                />
              </div>
              <div className="max-h-72 md:max-h-none md:flex-1 overflow-y-auto divide-y divide-border">
                {empleadosFiltrados.length === 0 && (
                  <div className="p-6 text-center text-sm text-muted">
                    {empleados.length === 0
                      ? 'No hay empleados cargados. Importalos desde Empleados.'
                      : 'Sin coincidencias.'}
                  </div>
                )}
                {empleadosFiltrados.map((emp) => {
                  const marcado = seleccionados.some((s) => s.empleadoId === emp.id);
                  return (
                    <button
                      key={emp.id}
                      type="button"
                      onClick={() => toggleEmpleado(emp)}
                      className="w-full flex items-center justify-between gap-3 px-3 py-2 text-left hover:bg-muted/5 transition-colors"
                    >
                      <div className="flex items-center gap-2 min-w-0">
                        <div
                          className={`h-4 w-4 rounded border flex items-center justify-center shrink-0 ${
                            marcado ? 'bg-primary border-primary' : 'border-border'
                          }`}
                        >
                          {marcado && <Check className="h-3 w-3 text-white" />}
                        </div>
                        <div className="min-w-0">
                          <div className="font-medium text-sm truncate">{emp.nombre}</div>
                          <div className="text-xs text-muted truncate">
                            {emp.legajo?.categoria?.nombre ?? 'Sin categoría'}
                            {emp.legajo?.empresa ? ` · ${emp.legajo.empresa.nombre}` : ''}
                            {emp.legajo?.jornal
                              ? ` · ${formatearMonto(emp.legajo.jornal, 'ARS')}/día`
                              : ' · sin jornal cargado'}
                          </div>
                        </div>
                      </div>
                    </button>
                  );
                })}
              </div>
            </div>
            </section>
          </aside>

          {/* ===== Columna derecha: detalle por persona ===== */}
          <section className="md:overflow-y-auto p-4 sm:p-5 space-y-3 border-t md:border-t-0 border-border">
            <h3 className="text-sm font-semibold">3. Detalle por persona</h3>
            {seleccionados.length === 0 ? (
              <div className="rounded-md border border-dashed border-border py-12 px-6 text-center text-sm text-muted">
                Elegí a las personas que trabajaron en la lista de la izquierda. Acá vas a cargar los
                días, las horas extra y los demás conceptos de cada una.
              </div>
            ) : (
              <div className="space-y-2">
                {seleccionados.map((s) => {
                  // Subtotal calculado con la MISMA función que el total general,
                  // para que la vista previa y el recibo nunca difieran (A2).
                  const sub = subtotalDe(s);
                  return (
                    <div
                      key={s.empleadoId}
                      className="border border-border rounded-md p-3 space-y-2"
                    >
                      <div className="flex items-center justify-between gap-2">
                        <div className="flex items-center gap-2 min-w-0">
                          <Iniciales nombre={s.nombre} className="h-7 w-7 text-[11px]" />
                          <div className="font-medium text-sm truncate">{s.nombre}</div>
                        </div>
                        <span className="ml-auto num text-sm font-semibold">
                          {formatearMonto(sub, 'ARS')}
                        </span>
                        <button
                          type="button"
                          onClick={() => quitarEmpleado(s.empleadoId)}
                          className="text-muted hover:text-foreground"
                          aria-label="Quitar"
                        >
                          <X className="h-4 w-4" />
                        </button>
                      </div>
                      <div className="grid grid-cols-2 md:grid-cols-5 gap-2 text-sm">
                        <div className="space-y-1">
                          <Label className="text-xs">Jornal</Label>
                          <div className="flex items-center gap-1 pt-2">
                            <span
                              className={`num ${s.jornal > 0 ? 'text-muted' : 'text-warning font-medium'}`}
                              title={s.jornal > 0 ? undefined : 'Sin jornal: cargalo con el lápiz para poder certificar días'}
                            >
                              {formatearMonto(s.jornal, 'ARS')}
                            </span>
                            <button
                              type="button"
                              onClick={() => setEditarJornalDe(s)}
                              className="text-muted hover:text-primary transition-colors"
                              title="Editar jornal del operario"
                              aria-label="Editar jornal"
                            >
                              <Pencil className="h-3 w-3" />
                            </button>
                          </div>
                        </div>
                        <div className="space-y-1">
                          <Label className="text-xs">Días</Label>
                          <Input
                            type="number"
                            step="0.5"
                            min="0"
                            max="6"
                            placeholder="0"
                            value={s.dias}
                            onChange={(e) =>
                              actualizarEmpleado(s.empleadoId, { dias: e.target.value })
                            }
                            className="num text-right"
                          />
                        </div>
                        <div className="space-y-1">
                          <Label className="text-xs">Hs extra</Label>
                          <Input
                            type="number"
                            step="0.5"
                            min="0"
                            max="12"
                            placeholder="0"
                            value={s.horasExtras}
                            onChange={(e) =>
                              actualizarEmpleado(s.empleadoId, {
                                horasExtras: e.target.value,
                              })
                            }
                            className="num text-right"
                          />
                        </div>
                        <div className="space-y-1 col-span-2">
                          <Label className="text-xs">Descripción (opcional)</Label>
                          <Input
                            value={s.descripcion}
                            onChange={(e) =>
                              actualizarEmpleado(s.empleadoId, { descripcion: e.target.value })
                            }
                            placeholder="Trabajo específico, notas…"
                          />
                        </div>
                      </div>

                      {modoSubcontratista && s.lineasPorTanto.length > 0 && (
                        <div className="rounded-md border border-primary/30 bg-primary/5 p-2.5 space-y-2">
                          <div className="flex items-center justify-between">
                            <Label className="text-xs font-semibold uppercase tracking-wide text-primary">
                              Líneas por tanto (otras obras)
                            </Label>
                            <Button
                              type="button"
                              variant="outline"
                              size="sm"
                              onClick={() =>
                                actualizarEmpleado(s.empleadoId, {
                                  lineasPorTanto: [
                                    ...s.lineasPorTanto,
                                    { obraId: '', monto: '', descripcion: '' },
                                  ],
                                })
                              }
                            >
                              <Plus className="h-3 w-3 mr-1" />
                              Agregar línea
                            </Button>
                          </div>
                          {s.lineasPorTanto.map((l, idx) => (
                            <div
                              key={idx}
                              className="grid grid-cols-[1fr_120px_1.5fr_auto] gap-2 items-center"
                            >
                              <Combobox
                                options={obrasOpts}
                                value={l.obraId}
                                onChange={(v) =>
                                  actualizarEmpleado(s.empleadoId, {
                                    lineasPorTanto: s.lineasPorTanto.map((x, i) =>
                                      i === idx ? { ...x, obraId: v } : x,
                                    ),
                                  })
                                }
                                placeholder="Obra…"
                                size="sm"
                              />
                              <MoneyInput
                                value={l.monto}
                                onChange={(v) =>
                                  actualizarEmpleado(s.empleadoId, {
                                    lineasPorTanto: s.lineasPorTanto.map((x, i) =>
                                      i === idx ? { ...x, monto: v } : x,
                                    ),
                                  })
                                }
                                placeholder="Monto"
                                className="h-8"
                              />
                              <Input
                                value={l.descripcion}
                                onChange={(e) =>
                                  actualizarEmpleado(s.empleadoId, {
                                    lineasPorTanto: s.lineasPorTanto.map((x, i) =>
                                      i === idx ? { ...x, descripcion: e.target.value } : x,
                                    ),
                                  })
                                }
                                placeholder="Qué trabajo se paga…"
                                className="h-8 text-xs"
                              />
                              <Button
                                type="button"
                                variant="ghost"
                                size="icon"
                                onClick={() =>
                                  actualizarEmpleado(s.empleadoId, {
                                    lineasPorTanto: s.lineasPorTanto.filter(
                                      (_, i) => i !== idx,
                                    ),
                                  })
                                }
                                className="h-8 w-8"
                              >
                                <Trash2 className="h-3.5 w-3.5" />
                              </Button>
                            </div>
                          ))}
                        </div>
                      )}

                      {/* Viáticos y bonos — reunión Dani 2/12. Solo se renderean
                          si hay al menos 1 línea, para no saturar la UI con
                          empleados que solo cobran jornales. El botón
                          "+ Agregar cargo" abajo permite sumarlos cuando se
                          necesitan. */}
                      {s.viajes.length > 0 && (
                        <ViajeBlock
                          lineas={s.viajes}
                          zonas={s.zonasDisponibles}
                          onChange={(nuevas) =>
                            actualizarEmpleado(s.empleadoId, { viajes: nuevas })
                          }
                        />
                      )}
                      {s.viaticos.length > 0 && (
                        <ExtrasBlock
                          titulo="Viáticos"
                          descripcionDefault="Viáticos"
                          tono="warning"
                          hint="Se registran pero son un gasto interno (no se agregan a la cta cte del contratista)."
                          lineas={s.viaticos}
                          obrasOpts={obrasOpts}
                          obraPrincipalLabel={obras.find((o) => o.id === obraId)?.nombre}
                          onChange={(nuevas) =>
                            actualizarEmpleado(s.empleadoId, { viaticos: nuevas })
                          }
                          conCategoria
                        />
                      )}
                      {s.boletos.length > 0 && (
                        <BoletoBlock
                          lineas={s.boletos}
                          obrasOpts={obrasOpts}
                          obraPrincipalLabel={obras.find((o) => o.id === obraId)?.nombre}
                          cantidadDefault={s.dias}
                          onChange={(nuevas) =>
                            actualizarEmpleado(s.empleadoId, { boletos: nuevas })
                          }
                        />
                      )}
                      {s.bonos.length > 0 && (
                        <ExtrasBlock
                          titulo="Bonos / Extras"
                          descripcionDefault="Bono"
                          tono="success"
                          hint="Pagos extraordinarios (ej. bono navideño). Suman al pago de la semana."
                          lineas={s.bonos}
                          obrasOpts={obrasOpts}
                          obraPrincipalLabel={obras.find((o) => o.id === obraId)?.nombre}
                          onChange={(nuevas) =>
                            actualizarEmpleado(s.empleadoId, { bonos: nuevas })
                          }
                        />
                      )}

                      <PrestamosBlock
                        empleado={s}
                        vigentes={prestamosPorEmpleado[s.empleadoId] ?? []}
                        onChange={(patch) => actualizarEmpleado(s.empleadoId, patch)}
                      />

                      {/* Dropdown "+ Agregar cargo" — reunión Dani 2/12: antes
                          se veían siempre los 4 bloques por persona ocupando
                          toda la pantalla. Ahora quedan ocultos hasta que el
                          usuario los agrega desde acá. */}
                      <AgregarCargoDropdown
                        modoSubcontratista={modoSubcontratista}
                        tieneViaticos={s.viaticos.length > 0}
                        tieneBonos={s.bonos.length > 0}
                        tieneBoletos={s.boletos.length > 0}
                        tieneViajes={s.viajes.length > 0}
                        onAgregarViaje={() =>
                          actualizarEmpleado(s.empleadoId, {
                            viajes: [...s.viajes, lineaViajeNueva(s.zonasDisponibles)],
                          })
                        }
                        tienePrestamoNuevo={s.prestamoNuevo !== null}
                        onAgregarLinea={() =>
                          actualizarEmpleado(s.empleadoId, {
                            lineasPorTanto: [
                              ...s.lineasPorTanto,
                              { obraId: '', monto: '', descripcion: '' },
                            ],
                          })
                        }
                        onAgregarViatico={() =>
                          actualizarEmpleado(s.empleadoId, {
                            viaticos: [
                              ...s.viaticos,
                              { obraId: '', monto: '', descripcion: '' },
                            ],
                          })
                        }
                        onAgregarBono={() =>
                          actualizarEmpleado(s.empleadoId, {
                            bonos: [
                              ...s.bonos,
                              { obraId: '', monto: '', descripcion: '' },
                            ],
                          })
                        }
                        onAgregarBoleto={() =>
                          actualizarEmpleado(s.empleadoId, {
                            boletos: [
                              ...s.boletos,
                              {
                                obraId: '',
                                // La cantidad se sincroniza con los días del
                                // empleado desde el BoletoBlock (efecto); no
                                // la seteamos acá para no fijarla si cargó el
                                // boleto antes que los días.
                                cantidad: '',
                                cantidadTocada: false,
                                // Precargar último valor usado (persistido en
                                // localStorage). Editable después.
                                valorUnitario: leerValorBoletoDefault(),
                                descripcion: '',
                              },
                            ],
                          })
                        }
                        onAgregarPrestamo={() =>
                          actualizarEmpleado(s.empleadoId, {
                            prestamoNuevo: { monto: '', cuotas: '' },
                          })
                        }
                      />

                      <div className="flex justify-end text-sm pt-1 border-t border-border">
                        <div>
                          Subtotal (neto a pagar):{' '}
                          <span className="font-semibold num">{formatearMonto(sub, 'ARS')}</span>
                        </div>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </section>
        </div>

        {/* ===== Pie fijo: resumen + acciones ===== */}
        <div className="shrink-0 border-t border-border bg-muted/5 px-5 sm:px-6 py-3 flex flex-col sm:flex-row sm:items-center gap-3">
          <div className="flex-1 min-w-0">
            <div className="text-xs text-muted truncate">
              {seleccionados.length} persona{seleccionados.length === 1 ? '' : 's'} ·{' '}
              {obraNombre ?? 'sin obra elegida'} · {formatearFechaContable(semanaInicio, false)} al{' '}
              {formatearFechaContable(semanaFin)}
            </div>
            <div className="text-lg leading-tight">
              Total a pagar{' '}
              <span className="font-bold num text-primary">{formatearMonto(total, 'ARS')}</span>
            </div>
          </div>
          <div className="flex gap-2 justify-end">
          <Button variant="outline" type="button" onClick={onClose}>
            Cancelar
          </Button>
          <Button
            type="button"
            onClick={() => crear.mutate()}
            disabled={crear.isPending || !obraId || seleccionados.length === 0}
          >
            {crear.isPending ? (
              <Loader2 className="h-4 w-4 animate-spin" />
            ) : (
              'Crear certificación'
            )}
          </Button>
          </div>
        </div>
      </DialogContent>
      {editarJornalDe && (
        <ActualizarJornalDialog
          empleadoId={editarJornalDe.empleadoId}
          jornalActual={String(editarJornalDe.jornal)}
          valorHoraExtraActual={String(editarJornalDe.valorHoraExtra)}
          onClose={() => setEditarJornalDe(null)}
          onSaved={({ jornal: nuevoJornal, valorHoraExtra: nuevoHE }) => {
            // Reflejo el nuevo jornal/HE en el state del wizard sin salir.
            setSeleccionados((prev) =>
              prev.map((e) =>
                e.empleadoId === editarJornalDe.empleadoId
                  ? { ...e, jornal: nuevoJornal, valorHoraExtra: nuevoHE }
                  : e,
              ),
            );
            qc.invalidateQueries({ queryKey: ['empleados'] });
            setEditarJornalDe(null);
          }}
        />
      )}
    </Dialog>
  );
}

/**
 * Bloque de préstamos por empleado dentro del wizard:
 * - "Préstamos vigentes": lista los préstamos con saldo > 0. Para cada uno,
 *   un input precargado con la cuota sugerida (monto / cantidadCuotas); el
 *   usuario puede dejarlo en 0 para no aplicar esta semana (Dani: la deuda
 *   sigue y se le avisa la semana siguiente).
 * - "Préstamo nuevo": si el empleado pide un préstamo, se carga monto +
 *   cantidad de cuotas semanales. Se crea al confirmar la cert, y en la
 *   semana siguiente ya aparece como vigente con cuota sugerida.
 */
/**
 * Bloque reutilizable para "Viáticos" y "Bonos / Extras" dentro del wizard
 * de certificación. N líneas con obra opcional (si falta, usa la obra
 * principal de la cert) + monto + descripción. Reunión Dani 2/12.
 */
/**
 * Dropdown "+ Agregar cargo" por persona en el wizard de certificación.
 * Reunión Dani 2/12: antes se veían siempre los 4 bloques por persona
 * (líneas por tanto, viáticos, bonos, préstamo), ocupando pantalla aunque
 * estuvieran vacíos. Ahora quedan ocultos hasta que se agregan desde acá.
 */
function AgregarCargoDropdown({
  modoSubcontratista,
  tieneViaticos,
  tieneBonos,
  tieneBoletos,
  tieneViajes,
  onAgregarViaje,
  tienePrestamoNuevo,
  onAgregarLinea,
  onAgregarViatico,
  onAgregarBono,
  onAgregarBoleto,
  onAgregarPrestamo,
}: {
  modoSubcontratista: boolean;
  tieneViaticos: boolean;
  tieneBonos: boolean;
  tieneBoletos: boolean;
  tieneViajes: boolean;
  onAgregarViaje: () => void;
  tienePrestamoNuevo: boolean;
  onAgregarLinea: () => void;
  onAgregarViatico: () => void;
  onAgregarBono: () => void;
  onAgregarBoleto: () => void;
  onAgregarPrestamo: () => void;
}) {
  const [open, setOpen] = useState(false);
  const ref = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!open) return;
    const onMouseDown = (e: MouseEvent) => {
      if (!ref.current?.contains(e.target as Node)) setOpen(false);
    };
    document.addEventListener('mousedown', onMouseDown);
    return () => document.removeEventListener('mousedown', onMouseDown);
  }, [open]);

  return (
    <div ref={ref} className="relative inline-block">
      <Button
        type="button"
        variant="outline"
        size="sm"
        onClick={() => setOpen((v) => !v)}
      >
        <Plus className="h-3 w-3 mr-1" />
        Agregar cargo
      </Button>
      {open && (
        <div className="absolute left-0 top-full mt-1 z-30 min-w-[220px] rounded-md border border-border bg-card shadow-xl overflow-hidden">
          {modoSubcontratista && (
            <OpcionAgregar
              label="Línea por tanto"
              hint="Trabajo en otra obra"
              onClick={() => {
                onAgregarLinea();
                setOpen(false);
              }}
            />
          )}
          <OpcionAgregar
            label={tieneViajes ? 'Otro viaje' : 'Viaje'}
            hint="Días y horas extra de viaje al valor de la zona"
            onClick={() => {
              onAgregarViaje();
              setOpen(false);
            }}
          />
          <OpcionAgregar
            label={tieneViaticos ? 'Otro viático' : 'Viático'}
            hint="Gasto interno (no suma a cta cte)"
            onClick={() => {
              onAgregarViatico();
              setOpen(false);
            }}
          />
          <OpcionAgregar
            label={tieneBonos ? 'Otro bono' : 'Bono / Extra'}
            hint="Ej. bono navideño, pago extraordinario"
            onClick={() => {
              onAgregarBono();
              setOpen(false);
            }}
          />
          <OpcionAgregar
            label={tieneBoletos ? 'Otro boleto' : 'Boleto'}
            hint="Pago de boletos: cantidad × valor unitario"
            onClick={() => {
              onAgregarBoleto();
              setOpen(false);
            }}
          />
          {!tienePrestamoNuevo && (
            <OpcionAgregar
              label="Préstamo nuevo"
              hint="Entregar un préstamo esta semana"
              onClick={() => {
                onAgregarPrestamo();
                setOpen(false);
              }}
            />
          )}
        </div>
      )}
    </div>
  );
}

function OpcionAgregar({
  label,
  hint,
  onClick,
}: {
  label: string;
  hint: string;
  onClick: () => void;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      className="w-full text-left px-3 py-2 hover:bg-muted/10 transition-colors border-b border-border last:border-0"
    >
      <div className="text-sm font-medium">{label}</div>
      <div className="text-[11px] text-muted">{hint}</div>
    </button>
  );
}

function ExtrasBlock({
  titulo,
  descripcionDefault,
  tono,
  hint,
  lineas,
  obrasOpts,
  obraPrincipalLabel,
  onChange,
  conCategoria = false,
}: {
  titulo: string;
  descripcionDefault: string;
  tono: 'warning' | 'success';
  hint: string;
  lineas: LineaExtra[];
  obrasOpts: Array<{ value: string; label: string }>;
  obraPrincipalLabel?: string;
  onChange: (nuevas: LineaExtra[]) => void;
  /** Si true, agrega selector de categoría buscable con alta inline. Reunión 3/12. */
  conCategoria?: boolean;
}) {
  const colorBorde = tono === 'warning' ? 'border-warning/40 bg-warning/5' : 'border-success/40 bg-success/5';
  const colorTxt = tono === 'warning' ? 'text-warning' : 'text-success';
  const { data: categorias = [] } = useQuery({
    queryKey: ['categorias', 'activas'],
    queryFn: () => categoriasService.list(true),
    enabled: conCategoria,
  });
  const categoriasOpts = useMemo(
    () => categorias.map((c) => ({ value: c.id, label: c.nombre, hint: c.codigo })),
    [categorias],
  );
  const [nuevaCatOpen, setNuevaCatOpen] = useState<{ idx: number } | null>(null);
  const qc = useQueryClient();

  return (
    <div className={`rounded-md border ${colorBorde} p-3 space-y-2`}>
      <div className="flex items-center justify-between">
        <Label className={`text-xs font-semibold uppercase tracking-wide ${colorTxt}`}>
          {titulo}
        </Label>
        <Button
          type="button"
          variant="outline"
          size="sm"
          onClick={() => onChange([...lineas, { obraId: '', monto: '', descripcion: '' }])}
        >
          <Plus className="h-3 w-3 mr-1" />
          Agregar {titulo.toLowerCase().split(' ')[0]}
        </Button>
      </div>
      {lineas.length === 0 && (
        <p className="text-[11px] text-muted italic">{hint}</p>
      )}
      {lineas.map((l, idx) => (
        <div key={idx} className="space-y-1.5">
          <div className="grid grid-cols-[1fr_120px_1.5fr_auto] gap-2 items-center">
            <Combobox
              options={obrasOpts}
              value={l.obraId}
              onChange={(v) => onChange(lineas.map((x, i) => (i === idx ? { ...x, obraId: v } : x)))}
              placeholder={obraPrincipalLabel ? `Obra principal: ${obraPrincipalLabel}` : 'Obra (opcional)'}
              allLabel="Obra principal de la cert"
              size="sm"
            />
            <MoneyInput
              value={l.monto}
              onChange={(v) => onChange(lineas.map((x, i) => (i === idx ? { ...x, monto: v } : x)))}
              placeholder="Monto"
              className="h-8"
            />
            <Input
              value={l.descripcion}
              onChange={(e) =>
                onChange(lineas.map((x, i) => (i === idx ? { ...x, descripcion: e.target.value } : x)))
              }
              placeholder={descripcionDefault}
              className="h-8 text-xs"
            />
            <Button
              type="button"
              variant="ghost"
              size="icon"
              className="h-8 w-8"
              onClick={() => onChange(lineas.filter((_, i) => i !== idx))}
            >
              <Trash2 className="h-3.5 w-3.5" />
            </Button>
          </div>
          {conCategoria && (
            <div className="grid grid-cols-[1fr_auto] gap-2 items-center pl-1">
              <Combobox
                options={categoriasOpts}
                value={l.categoriaId ?? ''}
                onChange={(v) =>
                  onChange(lineas.map((x, i) => (i === idx ? { ...x, categoriaId: v || undefined } : x)))
                }
                allLabel="Sin categoría"
                placeholder="Categoría (opcional)…"
                searchPlaceholder="Buscar categoría…"
                size="sm"
              />
              <button
                type="button"
                onClick={() => setNuevaCatOpen({ idx })}
                className="text-[11px] text-primary hover:underline shrink-0"
              >
                + Nueva
              </button>
            </div>
          )}
        </div>
      ))}
      {nuevaCatOpen !== null && (
        <NuevaCategoriaInline
          onClose={() => setNuevaCatOpen(null)}
          onCreada={(cat) => {
            const idx = nuevaCatOpen.idx;
            qc.invalidateQueries({ queryKey: ['categorias'] });
            onChange(lineas.map((x, i) => (i === idx ? { ...x, categoriaId: cat.id } : x)));
            setNuevaCatOpen(null);
          }}
        />
      )}
    </div>
  );
}

/** Diálogo liviano para crear una categoría desde adentro del wizard. */
function NuevaCategoriaInline({
  onClose,
  onCreada,
}: {
  onClose: () => void;
  onCreada: (cat: { id: string; nombre: string }) => void;
}) {
  const [nombre, setNombre] = useState('');
  const m = useMutation({
    // D10: el código lo deriva el backend desde el nombre.
    mutationFn: () =>
      categoriasService.create({
        nombre: nombre.trim(),
        tipo: 'MANO_DE_OBRA',
      }),
    onSuccess: (c) => {
      toast.success('Categoría creada');
      onCreada(c);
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
          <DialogTitle>Nueva categoría</DialogTitle>
          <DialogDescription>
            Ej: "Viático pasajes", "Viático almuerzo". Queda disponible en toda la app.
          </DialogDescription>
        </DialogHeader>
        <form
          onSubmit={(e) => {
            e.preventDefault();
            if (!nombre.trim()) return toast.error('Nombre es obligatorio');
            m.mutate();
          }}
          className="space-y-3"
        >
          <div className="space-y-1.5">
            <Label>Nombre *</Label>
            <Input value={nombre} onChange={(e) => setNombre(e.target.value)} required autoFocus />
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

/** Bloque Boleto: línea por obra con cantidad × valor unitario. Reunión 3/12.
 *  - `cantidadDefault`: típicamente los días cargados del empleado. Mientras
 *    el usuario no toque manualmente el campo cantidad, se mantiene
 *    sincronizado con este valor (actualización en vivo). Apenas lo edita,
 *    la línea queda "tocada" y se respeta lo que puso.
 *  - El `valorUnitario` se precarga desde localStorage (último usado) y se
 *    actualiza allí cada vez que el usuario lo edita. */
/** Línea de viaje nueva: precarga la primera zona del empleado (si tiene). */
function lineaViajeNueva(zonas: ZonaEmpleado[]): LineaViaje {
  const z = zonas[0];
  return {
    zona: z?.nombre ?? '',
    cantidad: '',
    valorUnitario: z ? String(z.monto) : '',
    horasExtra: '',
    valorHoraExtra: z ? String(z.valorHoraExtra) : '',
    descripcion: '',
  };
}

/**
 * Cargo "Viaje": días de viaje × jornal de la zona. El valor se trae del
 * jornal por zona configurado en "Jornales y actualizaciones" y se puede
 * cambiar a mano para esta certificación (no modifica lo configurado).
 */
function ViajeBlock({
  lineas,
  zonas,
  onChange,
}: {
  lineas: LineaViaje[];
  zonas: ZonaEmpleado[];
  onChange: (nuevas: LineaViaje[]) => void;
}) {
  const opciones = zonas.map((z) => ({
    value: z.nombre,
    label: `${z.nombre} · ${formatearMonto(z.monto, 'ARS')}/día`,
  }));
  const set = (idx: number, patch: Partial<LineaViaje>) =>
    onChange(lineas.map((x, i) => (i === idx ? { ...x, ...patch } : x)));

  return (
    <div className="rounded-md border border-primary/40 bg-primary/5 p-3 space-y-2">
      <div className="flex items-center justify-between gap-2">
        <Label className="text-xs font-semibold uppercase tracking-wide text-primary">
          Viajes
        </Label>
        <span className="text-[11px] text-muted">Días y horas extra al valor de la zona</span>
      </div>
      {zonas.length === 0 && (
        <p className="text-[11px] text-muted">
          Este empleado no tiene jornales por zona: cargá el valor a mano o configuralo en
          "Jornales y actualizaciones" para que se complete solo.
        </p>
      )}
      {lineas.map((l, idx) => {
        const total =
          (Number(l.cantidad) || 0) * (Number(l.valorUnitario) || 0) +
          (Number(l.horasExtra) || 0) * (Number(l.valorHoraExtra) || 0);
        const zona = zonas.find((z) => z.nombre === l.zona);
        const editado =
          zona != null &&
          (Number(l.valorUnitario) !== zona.monto ||
            Number(l.valorHoraExtra) !== zona.valorHoraExtra);
        return (
          <div key={idx} className="space-y-1">
            <div className="grid grid-cols-[1fr_80px_140px_1fr_auto] gap-2 items-center">
              <Combobox
                options={opciones}
                value={l.zona}
                onChange={(v) => {
                  const z = zonas.find((x) => x.nombre === v);
                  set(
                    idx,
                    z
                      ? { zona: v, valorUnitario: String(z.monto), valorHoraExtra: String(z.valorHoraExtra) }
                      : { zona: v },
                  );
                }}
                placeholder={zonas.length ? 'Elegí la zona' : 'Valor a mano'}
                allLabel="Valor a mano"
                size="sm"
              />
              <Input
                type="number"
                min="0"
                step="0.5"
                value={l.cantidad}
                onChange={(e) => set(idx, { cantidad: e.target.value })}
                placeholder="Días"
                aria-label="Días de viaje"
                className="h-8 text-xs num text-right"
              />
              <MoneyInput
                value={l.valorUnitario}
                onChange={(v) => set(idx, { valorUnitario: v })}
                placeholder="$ por día"
                aria-label="Jornal de viaje por día"
                className="h-8 text-xs"
              />
              <div className="flex items-center gap-2">
                <Input
                  value={l.descripcion}
                  onChange={(e) => set(idx, { descripcion: e.target.value })}
                  placeholder="Detalle (opcional)"
                  className="h-8 text-xs"
                />
                <span className="text-xs num text-primary font-medium shrink-0">
                  = {formatearMonto(total, 'ARS')}
                </span>
              </div>
              <Button
                type="button"
                variant="ghost"
                size="icon"
                className="h-8 w-8"
                aria-label="Quitar viaje"
                onClick={() => onChange(lineas.filter((_, i) => i !== idx))}
              >
                <Trash2 className="h-3.5 w-3.5" />
              </Button>
            </div>
            <div className="grid grid-cols-[1fr_80px_140px_1fr_auto] gap-2 items-center">
              <span className="text-[11px] text-muted text-right pr-1">Horas extra del viaje</span>
              <Input
                type="number"
                min="0"
                step="0.5"
                value={l.horasExtra}
                onChange={(e) => set(idx, { horasExtra: e.target.value })}
                placeholder="Hs"
                aria-label="Horas extra del viaje"
                className="h-8 text-xs num text-right"
              />
              <MoneyInput
                value={l.valorHoraExtra}
                onChange={(v) => set(idx, { valorHoraExtra: v })}
                placeholder="$ por hora"
                aria-label="Valor de la hora extra de viaje"
                className="h-8 text-xs"
              />
              <span />
              <span className="w-8" />
            </div>
            {editado && zona && (
              <p className="text-[11px] text-muted">
                Valor cambiado a mano (en {zona.nombre}: {formatearMonto(zona.monto, 'ARS')}/día y{' '}
                {formatearMonto(zona.valorHoraExtra, 'ARS')}/hora extra).{' '}
                <button
                  type="button"
                  className="underline hover:text-foreground"
                  onClick={() =>
                    set(idx, {
                      valorUnitario: String(zona.monto),
                      valorHoraExtra: String(zona.valorHoraExtra),
                    })
                  }
                >
                  Volver a los de la zona
                </button>
              </p>
            )}
          </div>
        );
      })}
    </div>
  );
}

function BoletoBlock({
  lineas,
  obrasOpts,
  obraPrincipalLabel,
  cantidadDefault,
  onChange,
}: {
  lineas: LineaBoleto[];
  obrasOpts: Array<{ value: string; label: string }>;
  obraPrincipalLabel?: string;
  cantidadDefault?: string;
  onChange: (nuevas: LineaBoleto[]) => void;
}) {
  // Sincronización en vivo: si el usuario cambia los días del empleado,
  // actualizar la cantidad de los boletos que todavía no fueron editados.
  useEffect(() => {
    const target = cantidadDefault && Number(cantidadDefault) > 0 ? cantidadDefault : '';
    const needsUpdate = lineas.some((l) => !l.cantidadTocada && l.cantidad !== target);
    if (needsUpdate) {
      onChange(lineas.map((l) => (l.cantidadTocada ? l : { ...l, cantidad: target })));
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [cantidadDefault]);

  return (
    <div className="rounded-md border border-primary/40 bg-primary/5 p-3 space-y-2">
      <div className="flex items-center justify-between">
        <Label className="text-xs font-semibold uppercase tracking-wide text-primary">
          Boletos
        </Label>
        <Button
          type="button"
          variant="outline"
          size="sm"
          onClick={() =>
            onChange([
              ...lineas,
              {
                obraId: '',
                cantidad: '',
                cantidadTocada: false,
                valorUnitario: leerValorBoletoDefault(),
                descripcion: '',
              },
            ])
          }
        >
          <Plus className="h-3 w-3 mr-1" />
          Agregar boleto
        </Button>
      </div>
      {lineas.length === 0 && (
        <p className="text-[11px] text-muted italic">
          Pago de boletos (transporte). Cantidad × valor unitario = monto. Ej: 6 boletos × $5.000.
          La cantidad se autocompleta con los días del empleado y el valor por unidad se recuerda.
        </p>
      )}
      {lineas.map((l, idx) => {
        const total = (Number(l.cantidad) || 0) * (Number(l.valorUnitario) || 0);
        return (
          <div key={idx} className="grid grid-cols-[1fr_80px_130px_1fr_auto] gap-2 items-center">
            <Combobox
              options={obrasOpts}
              value={l.obraId}
              onChange={(v) => onChange(lineas.map((x, i) => (i === idx ? { ...x, obraId: v } : x)))}
              placeholder={obraPrincipalLabel ? `Obra principal: ${obraPrincipalLabel}` : 'Obra (opcional)'}
              allLabel="Obra principal de la cert"
              size="sm"
            />
            <Input
              type="number"
              min="0"
              step="1"
              value={l.cantidad}
              onChange={(e) =>
                onChange(
                  lineas.map((x, i) =>
                    i === idx ? { ...x, cantidad: e.target.value, cantidadTocada: true } : x,
                  ),
                )
              }
              placeholder="Cant."
              className="h-8 text-xs num text-right"
            />
            <BoletoValorInput
              value={l.valorUnitario}
              onChange={(v) =>
                onChange(lineas.map((x, i) => (i === idx ? { ...x, valorUnitario: v } : x)))
              }
              placeholder="$ por unidad"
              className="h-8"
            />
            <div className="flex items-center gap-2">
              <Input
                value={l.descripcion}
                onChange={(e) =>
                  onChange(lineas.map((x, i) => (i === idx ? { ...x, descripcion: e.target.value } : x)))
                }
                placeholder="Detalle (opcional)"
                className="h-8 text-xs"
              />
              <span className="text-xs num text-primary font-medium shrink-0">
                = {formatearMonto(total, 'ARS')}
              </span>
            </div>
            <Button
              type="button"
              variant="ghost"
              size="icon"
              className="h-8 w-8"
              onClick={() => onChange(lineas.filter((_, i) => i !== idx))}
            >
              <Trash2 className="h-3.5 w-3.5" />
            </Button>
          </div>
        );
      })}
    </div>
  );
}

function PrestamosBlock({
  empleado,
  vigentes,
  onChange,
}: {
  empleado: EmpleadoCargado;
  vigentes: Array<{
    id: string;
    fecha: string;
    monto: string;
    saldoPendiente: string;
    cantidadCuotas?: number | null;
    _count?: { aplicaciones: number };
  }>;
  onChange: (patch: Partial<EmpleadoCargado>) => void;
}) {
  const tienePrestamoNuevo = empleado.prestamoNuevo !== null;

  function setAplicacion(prestamoId: string, monto: string) {
    const nuevo = { ...empleado.aplicacionesPrestamo };
    if (!monto || Number(monto) === 0) delete nuevo[prestamoId];
    else nuevo[prestamoId] = monto;
    onChange({ aplicacionesPrestamo: nuevo });
  }

  // Reunión Dani 2/12: si no hay vigentes ni préstamo nuevo, no mostramos el
  // bloque para no saturar la UI. El dropdown "+ Agregar cargo" afuera
  // permite activarlo cuando se necesita.
  if (vigentes.length === 0 && !tienePrestamoNuevo) {
    return null;
  }

  return (
    <div className="rounded-md border border-warning/40 bg-warning/5 p-2.5 space-y-2">
      <div className="flex items-center justify-between">
        <Label className="text-xs font-semibold uppercase tracking-wide text-warning">
          Préstamos
        </Label>
      </div>

      {vigentes.map((p) => {
        const saldo = Number(p.saldoPendiente);
        const aplicadas = p._count?.aplicaciones ?? 0;
        const cuotaSugerida =
          p.cantidadCuotas && p.cantidadCuotas > 0
            ? Math.min(Number(p.monto) / p.cantidadCuotas, saldo)
            : saldo;
        const aplicando = empleado.aplicacionesPrestamo[p.id] ?? '';
        const totalCuotas = p.cantidadCuotas ?? 0;
        const cuotaN = aplicadas + 1;
        return (
          <div key={p.id} className="rounded bg-card border border-border p-2 space-y-1">
            <div className="flex items-center justify-between gap-2 text-xs">
              <div>
                <div className="font-medium">
                  Préstamo del {formatearFecha(p.fecha)} · {formatearMonto(p.monto, 'ARS')}
                  {totalCuotas > 0 && (
                    <span className="text-muted ml-1">
                      · cuota {cuotaN}/{totalCuotas}
                    </span>
                  )}
                </div>
                <div className="text-muted">
                  Saldo: {formatearMonto(saldo, 'ARS')} · Sugerida:{' '}
                  {formatearMonto(cuotaSugerida, 'ARS')}
                </div>
              </div>
              <div className="flex items-center gap-2 shrink-0">
                <Label className="text-[11px] text-muted">Aplicar</Label>
                <Input
                  type="number"
                  step="0.01"
                  min="0"
                  max={saldo}
                  value={aplicando}
                  onChange={(e) => setAplicacion(p.id, e.target.value)}
                  placeholder="0"
                  className="num text-right h-7 text-xs w-24"
                />
                {!aplicando && (
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    className="h-7 px-2 text-[11px]"
                    onClick={() => setAplicacion(p.id, cuotaSugerida.toFixed(2))}
                  >
                    Aplicar sugerida
                  </Button>
                )}
              </div>
            </div>
          </div>
        );
      })}

      {tienePrestamoNuevo && empleado.prestamoNuevo && (
        <div className="rounded bg-card border border-primary/30 p-2 space-y-2">
          <div className="flex items-center justify-between">
            <Label className="text-[11px] font-semibold text-primary">
              Préstamo nuevo a entregar
            </Label>
            <button
              type="button"
              onClick={() => onChange({ prestamoNuevo: null })}
              className="text-muted hover:text-foreground"
              aria-label="Quitar préstamo"
            >
              <X className="h-3.5 w-3.5" />
            </button>
          </div>
          <div className="grid grid-cols-[1fr_120px] gap-2">
            <div className="space-y-1">
              <Label className="text-[11px]">Monto</Label>
              <Input
                type="number"
                step="0.01"
                min="0"
                value={empleado.prestamoNuevo.monto}
                onChange={(e) =>
                  onChange({
                    prestamoNuevo: { ...empleado.prestamoNuevo!, monto: e.target.value },
                  })
                }
                placeholder="Ej: 100000"
                className="num text-right h-8 text-xs"
              />
            </div>
            <div className="space-y-1">
              <Label className="text-[11px]">Cuotas (semanas)</Label>
              <Input
                type="number"
                step="1"
                min="1"
                max="52"
                value={empleado.prestamoNuevo.cuotas}
                onChange={(e) =>
                  onChange({
                    prestamoNuevo: { ...empleado.prestamoNuevo!, cuotas: e.target.value },
                  })
                }
                className="num text-right h-8 text-xs"
              />
            </div>
          </div>
          <p className="text-[10px] text-muted">
            El préstamo se entrega como parte de esta certificación (suma al neto). Las cuotas se
            descuentan automáticamente en las próximas semanas; podés saltar alguna si el empleado
            lo pide.
          </p>
        </div>
      )}
    </div>
  );
}

/**
 * MoneyInput + dropdown de historial de valores unitarios de boleto.
 * Al enfocar el campo, lista los últimos precios usados (persistidos en
 * localStorage). Click en uno → autocompleta. El valor tipeado manualmente
 * se agrega al historial al perder el foco (blur). Pedido Dani 3/12.
 */
function BoletoValorInput({
  value,
  onChange,
  placeholder,
  className,
}: {
  value: string;
  onChange: (v: string) => void;
  placeholder?: string;
  className?: string;
}) {
  const [open, setOpen] = useState(false);
  const [historial, setHistorial] = useState<string[]>(() => leerHistorialBoletos());
  const containerRef = useRef<HTMLDivElement>(null);

  // Cerrar al clickear afuera
  useEffect(() => {
    if (!open) return;
    const handler = (e: MouseEvent) => {
      if (containerRef.current && !containerRef.current.contains(e.target as Node)) {
        setOpen(false);
      }
    };
    document.addEventListener('mousedown', handler);
    return () => document.removeEventListener('mousedown', handler);
  }, [open]);

  function handleBlur() {
    // Guardar lo que quedó en el campo al salir (si es un valor válido nuevo).
    if (value && Number(value) > 0 && !historial.includes(value)) {
      agregarAlHistorialBoletos(value);
      setHistorial(leerHistorialBoletos());
    }
  }

  return (
    <div className="relative" ref={containerRef}>
      <MoneyInput
        value={value}
        onChange={onChange}
        onFocus={() => {
          setHistorial(leerHistorialBoletos());
          setOpen(true);
        }}
        onBlur={handleBlur}
        placeholder={placeholder}
        className={className}
      />
      {open && historial.length > 0 && (
        <div className="absolute left-0 right-0 top-full mt-1 z-50 bg-card border border-border rounded-md shadow-xl py-1 max-h-60 overflow-y-auto">
          <div className="px-2 py-1 text-[10px] font-semibold uppercase tracking-wide text-muted border-b border-border mb-1">
            Precios usados
          </div>
          {historial.map((v, i) => (
            <button
              key={`${v}-${i}`}
              type="button"
              onMouseDown={(e) => {
                // Prevenir blur del input (que se dispararía antes del click)
                e.preventDefault();
              }}
              onClick={() => {
                onChange(v);
                setOpen(false);
              }}
              className="w-full flex items-center justify-between px-2 py-1.5 text-xs hover:bg-muted/10 transition-colors"
            >
              <span className="num font-medium">{formatearMonto(v, 'ARS')}</span>
              {i === 0 && (
                <span className="text-[9px] text-primary uppercase tracking-wide">último</span>
              )}
            </button>
          ))}
          <button
            type="button"
            onMouseDown={(e) => e.preventDefault()}
            onClick={() => {
              if (typeof window !== 'undefined') {
                window.localStorage.removeItem(LS_BOLETO_HISTORIAL);
                window.localStorage.removeItem(LS_BOLETO_VALOR_DEFAULT_OLD);
              }
              setHistorial([]);
              setOpen(false);
            }}
            className="w-full px-2 py-1.5 text-[10px] text-muted hover:text-danger transition-colors border-t border-border mt-1"
          >
            Limpiar historial
          </button>
        </div>
      )}
    </div>
  );
}
