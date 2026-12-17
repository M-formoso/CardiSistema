import { useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { keepPreviousData, useQuery, useQueryClient } from '@tanstack/react-query';
import { Area, AreaChart, ResponsiveContainer } from 'recharts';
import {
  ArrowDownRight,
  ArrowUpRight,
  Building2,
  Download,
  Loader2,
  Minus,
  Receipt,
  TrendingUp,
  Wallet,
} from 'lucide-react';
import { Button } from '@/components/ui/button';
import { cn } from '@/lib/utils';
import { formatearMonto } from '@/lib/formatters';
import { reportesService } from '@/services/reportesService';
import type { Movimiento } from '@/services/movimientosService';
import { MovimientoDetalleDialog } from '@/pages/billetera/MovimientoDetalleDialog';
import { MovimientoEditarDialog } from '@/pages/billetera/MovimientoEditarDialog';
import {
  ETIQUETA_DIMENSION,
  FILTROS_VACIOS,
  OTROS,
  SIN_BENEFICIARIO,
  SIN_OBRA,
  agrupar,
  asignarColores,
  coloresParaSeries,
  construirDiccionario,
  diasEntre,
  enriquecer,
  filtrar,
  formatearCompacto,
  formatearFechaCorta,
  granularidadSugerida,
  matriz,
  periodoAnterior,
  porcentaje,
  rangoDeBucket,
  serieTemporal,
  type Dimension,
  type Granularidad,
  type Hecho,
} from './agregaciones';
import { BarraFiltros } from './BarraFiltros';
import { Segmentado, TarjetaGrafico, Vacio } from './comunes';
import { GraficoEvolucion } from './GraficoEvolucion';
import { RankingBarras } from './RankingBarras';
import { BarraComposicion, GraficoDona } from './GraficoDona';
import { MatrizCalor } from './MatrizCalor';
import { PresupuestoObras } from './PresupuestoObras';
import { TablaMovimientos } from './TablaMovimientos';
import { useEstadoPanel } from './useEstadoPanel';

const TIPOS_BENEFICIARIO = [
  { valor: 'todos', label: 'Todos' },
  { valor: 'EMPLEADO', label: 'Empleados' },
  { valor: 'CONTRATISTA', label: 'Contratistas' },
  { valor: 'PROVEEDOR', label: 'Proveedores' },
  { valor: 'PROFESIONAL', label: 'Profesionales' },
] as const;
type TipoVista = (typeof TIPOS_BENEFICIARIO)[number]['valor'];

export function PanelAnalitica() {
  const estado = useEstadoPanel();
  const { desde, hasta, moneda, filtros, toggle } = estado;
  const qc = useQueryClient();

  // Vista de cada gráfico (no son filtros globales)
  const [granularidad, setGranularidad] = useState<Granularidad | null>(null);
  const [apilar, setApilar] = useState<Dimension | 'nada'>('categoria');
  const [acumulado, setAcumulado] = useState(false);
  const [filasMatriz, setFilasMatriz] = useState<Dimension>('obra');
  const [tipoVista, setTipoVista] = useState<TipoVista>('todos');
  const [detalleId, setDetalleId] = useState<string | null>(null);
  const [editarMov, setEditarMov] = useState<Movimiento | null>(null);

  const anterior = periodoAnterior(desde, hasta);
  const { data, isLoading, isError, isFetching, refetch } = useQuery({
    queryKey: ['reportes', 'analitica', { desde: anterior.desde, hasta }],
    // Trae también el período anterior para comparar en los KPIs.
    queryFn: () => reportesService.analitica({ desde: anterior.desde, hasta }),
    placeholderData: keepPreviousData,
  });

  const dic = useMemo(() => (data ? construirDiccionario(data) : null), [data]);
  const hechos = useMemo<Hecho[]>(() => (data ? enriquecer(data) : []), [data]);
  const rango = useMemo(() => ({ desde, hasta }), [desde, hasta]);

  const enPeriodo = useMemo(() => filtrar(hechos, FILTROS_VACIOS, rango), [hechos, rango]);
  const filtrados = useMemo(() => filtrar(hechos, filtros, rango), [hechos, filtros, rango]);
  const filtradosAnt = useMemo(
    () => filtrar(hechos, filtros, anterior),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [hechos, filtros, anterior.desde, anterior.hasta],
  );
  const colores = useMemo(
    () => (dic ? asignarColores(hechos, filtros, rango, moneda, dic) : null),
    [hechos, filtros, rango, moneda, dic],
  );

  /** Datos para el gráfico de una dimensión: filtro cruzado (ignora el propio). */
  const porDimension = (d: Dimension) =>
    dic ? agrupar(filtrar(hechos, filtros, rango, d), d, moneda, dic) : [];

  const gran = granularidad ?? granularidadSugerida(desde, hasta);

  const serie = useMemo(
    () =>
      dic
        ? serieTemporal(filtrados, {
            desde,
            hasta,
            granularidad: gran,
            moneda,
            apilar: apilar === 'nada' ? null : apilar,
            acumulado,
            dic,
          })
        : { filas: [], series: [] },
    [filtrados, desde, hasta, gran, moneda, apilar, acumulado, dic],
  );

  const sparkline = useMemo(
    () =>
      dic
        ? serieTemporal(filtrados, {
            desde,
            hasta,
            granularidad: gran,
            moneda,
            apilar: null,
            acumulado: false,
            dic,
          }).filas
        : [],
    [filtrados, desde, hasta, gran, moneda, dic],
  );

  const datosMatriz = useMemo(
    () => (dic ? matriz(filtrados, filasMatriz, 'categoria', moneda, dic) : null),
    [filtrados, filasMatriz, moneda, dic],
  );

  if (isLoading || !data || !dic || !colores) {
    return (
      <div className="py-24 text-center text-muted">
        {isError ? (
          <div className="space-y-3">
            <p>No se pudieron cargar los reportes.</p>
            <Button variant="outline" size="sm" onClick={() => refetch()}>
              Reintentar
            </Button>
          </div>
        ) : (
          <>
            <Loader2 className="inline h-4 w-4 animate-spin mr-2" />
            Armando los gráficos…
          </>
        )}
      </div>
    );
  }

  // ======================= KPIs =======================
  const total = suma(filtrados, moneda);
  const totalOtra = suma(filtrados, moneda === 'ARS' ? 'USD' : 'ARS');
  const totalAnt = suma(filtradosAnt, moneda);
  const variacion = totalAnt > 0 ? ((total - totalAnt) / totalAnt) * 100 : null;
  const cantMovs = new Set(filtrados.map((h) => h.movimientoId)).size;
  const meses = Math.max(diasEntre(desde, hasta) / 30.44, 1);
  const obrasRank = porDimension('obra');
  const categoriasRank = porDimension('categoria');
  const obraTop = agrupar(filtrados, 'obra', moneda, dic)[0];
  const catTop = agrupar(filtrados, 'categoria', moneda, dic)[0];

  const colorDe = (d: Dimension) => (k: string) => colores[d].get(k) ?? 'var(--viz-otros)';

  // Beneficiarios: vista por tipo (local) sobre el filtro cruzado
  const beneficiariosRank = (() => {
    const base = filtrar(hechos, filtros, rango, 'beneficiario').filter(
      (h) =>
        h.claves.beneficiario !== SIN_BENEFICIARIO &&
        (tipoVista === 'todos' || h.claves.tipoBeneficiario === tipoVista),
    );
    return agrupar(base, 'beneficiario', moneda, dic);
  })();
  const tipoDeBenef = new Map(data.beneficiarios.map((b) => [b.id, b.tipo]));

  const obraUnica =
    filtros.obra.length === 1 && filtros.obra[0] !== SIN_OBRA ? filtros.obra[0] : null;

  const exportar = () => {
    // Traduce los filtros del panel a los del export (cliente → sus obras,
    // tipo de beneficiario → beneficiarios de ese tipo con gasto).
    let obraIds = filtros.obra.filter((o) => o !== SIN_OBRA);
    let sinObra = filtros.obra.includes(SIN_OBRA);
    if (filtros.cliente.length) {
      const deClientes = data.obras
        .filter((o) => o.clienteId && filtros.cliente.includes(o.clienteId))
        .map((o) => o.id);
      obraIds = filtros.obra.length ? obraIds.filter((o) => deClientes.includes(o)) : deClientes;
      sinObra = false;
      if (!obraIds.length) obraIds = ['ninguna'];
    }
    let beneficiarioIds = filtros.beneficiario.filter((b) => b !== SIN_BENEFICIARIO);
    if (filtros.tipoBeneficiario.length) {
      const deTipo = data.beneficiarios
        .filter((b) => filtros.tipoBeneficiario.includes(b.tipo))
        .map((b) => b.id);
      beneficiarioIds = beneficiarioIds.length
        ? beneficiarioIds.filter((b) => deTipo.includes(b))
        : deTipo;
      if (!beneficiarioIds.length) beneficiarioIds = ['ninguno'];
    }
    return reportesService.downloadMovimientosExcel({
      soloEgresos: true,
      desde,
      hasta,
      obraIds: obraIds.join(',') || undefined,
      sinObra: sinObra || undefined,
      categoriaIds: filtros.categoria.filter((c) => !c.startsWith('__')).join(',') || undefined,
      beneficiarioIds: beneficiarioIds.join(',') || undefined,
      cajaIds: filtros.caja.join(',') || undefined,
      medios: filtros.medio.join(',') || undefined,
    });
  };

  const refrescar = () => {
    qc.invalidateQueries({ queryKey: ['reportes'] });
    qc.invalidateQueries({ queryKey: ['movimientos'] });
  };

  return (
    <div className="space-y-5">
      <BarraFiltros estado={estado} hechosPeriodo={enPeriodo} dic={dic} />

      <div className="flex items-center justify-between gap-2 flex-wrap">
        <p className="text-xs text-muted flex items-center gap-2">
          Del {formatearFechaCorta(desde)} al {formatearFechaCorta(hasta)} · egresos confirmados
          {isFetching && <Loader2 className="h-3 w-3 animate-spin" aria-label="Actualizando" />}
        </p>
        <div className="flex gap-2 flex-wrap">
          {obraUnica && (
            <Link to={`/reportes/obras/${obraUnica}?desde=${desde}&hasta=${hasta}`}>
              <Button variant="outline" size="sm">
                <Building2 className="h-4 w-4 mr-1" />
                Ficha de la obra
              </Button>
            </Link>
          )}
          <Button
            variant="outline"
            size="sm"
            onClick={() => reportesService.downloadGastoPorObraExcel({ desde, hasta })}
            title="Gastado por obra en el período, contra el monto contratado"
          >
            <Download className="h-4 w-4 mr-1" />
            Gasto por obra (Excel)
          </Button>
          <Button
            variant="outline"
            size="sm"
            onClick={exportar}
            disabled={cantMovs === 0}
            title="Los movimientos con los filtros aplicados"
          >
            <Download className="h-4 w-4 mr-1" />
            Movimientos (Excel)
          </Button>
        </div>
      </div>

      {/* ======================= KPIs ======================= */}
      <div className="grid gap-3 grid-cols-2 lg:grid-cols-4">
        <div className="col-span-2 lg:col-span-1 rounded-xl border border-border bg-card p-4 shadow-sm relative overflow-hidden">
          <div className="flex items-center justify-between text-xs text-muted">
            <span className="font-medium uppercase tracking-wider">Total gastado</span>
            <Wallet className="h-4 w-4" aria-hidden />
          </div>
          <div className="text-2xl font-bold num mt-1 truncate">{formatearMonto(total, moneda)}</div>
          <div className="text-xs text-muted num">
            ≈ {formatearMonto(totalOtra, moneda === 'ARS' ? 'USD' : 'ARS')}
          </div>
          <Variacion valor={variacion} />
          <div className="h-10 -mx-4 -mb-4 mt-2" aria-hidden>
            <ResponsiveContainer width="100%" height="100%">
              <AreaChart data={sparkline} margin={{ top: 2, right: 0, left: 0, bottom: 0 }}>
                <Area
                  type="monotone"
                  dataKey="total"
                  stroke="hsl(var(--primary))"
                  strokeWidth={2}
                  fill="hsl(var(--primary))"
                  fillOpacity={0.12}
                  isAnimationActive={false}
                />
              </AreaChart>
            </ResponsiveContainer>
          </div>
        </div>
        <Kpi
          titulo="Movimientos"
          icono={<Receipt className="h-4 w-4" aria-hidden />}
          valor={cantMovs.toLocaleString('es-AR')}
          detalle={
            cantMovs ? `Promedio ${formatearCompacto(total / cantMovs, moneda)} por pago` : '—'
          }
        />
        <Kpi
          titulo="Promedio mensual"
          icono={<TrendingUp className="h-4 w-4" aria-hidden />}
          valor={formatearCompacto(total / meses, moneda)}
          detalle={`${formatearCompacto(total / diasEntre(desde, hasta), moneda)} por día`}
        />
        <Kpi
          titulo="Donde más se gastó"
          icono={<Building2 className="h-4 w-4" aria-hidden />}
          valor={obraTop ? obraTop.nombre : '—'}
          valorChico
          detalle={
            obraTop
              ? `${porcentaje(obraTop.valor, total)} del total${catTop ? ` · más en ${catTop.nombre}` : ''}`
              : 'Sin gastos'
          }
          onClick={
            obraTop && obraTop.clave !== OTROS ? () => toggle('obra', obraTop.clave) : undefined
          }
        />
      </div>

      {/* ======================= Evolución ======================= */}
      <TarjetaGrafico
        titulo="Evolución del gasto"
        subtitulo={
          acumulado
            ? 'Gasto acumulado en el período'
            : 'Clic en una barra para hacer zoom en ese período'
        }
        acciones={
          <>
            <label className="flex items-center gap-1.5 text-xs text-muted">
              Separar por
              <select
                value={apilar}
                onChange={(e) => setApilar(e.target.value as Dimension | 'nada')}
                className="h-7 rounded-md border border-border bg-card px-2 text-xs text-foreground"
              >
                <option value="nada">Nada (total)</option>
                {(['categoria', 'obra', 'tipoBeneficiario', 'medio', 'caja', 'cliente'] as const).map(
                  (d) => (
                    <option key={d} value={d}>
                      {ETIQUETA_DIMENSION[d]}
                    </option>
                  ),
                )}
              </select>
            </label>
            <Segmentado
              ariaLabel="Agrupar por"
              opciones={[
                { valor: 'dia', label: 'Día' },
                { valor: 'semana', label: 'Semana' },
                { valor: 'mes', label: 'Mes' },
              ]}
              valor={gran}
              onChange={setGranularidad}
            />
            <Segmentado
              ariaLabel="Modo"
              opciones={[
                { valor: 'periodo', label: 'Por período' },
                { valor: 'acumulado', label: 'Acumulado' },
              ]}
              valor={acumulado ? 'acumulado' : 'periodo'}
              onChange={(v) => setAcumulado(v === 'acumulado')}
            />
          </>
        }
      >
        <GraficoEvolucion
          filas={serie.filas}
          series={serie.series}
          moneda={moneda}
          acumulado={acumulado}
          color={
            apilar === 'nada'
              ? null
              : coloresParaSeries(
                  serie.series.map((x) => x.clave),
                  colores[apilar],
                )
          }
          onClickBucket={
            gran === 'dia'
              ? undefined
              : (clave) => {
                  estado.setRango(rangoDeBucket(clave, gran, rango), true);
                  setGranularidad(null);
                }
          }
        />
      </TarjetaGrafico>

      {/* ======================= Obras + categorías ======================= */}
      <div className="grid gap-5 lg:grid-cols-12">
        <TarjetaGrafico
          className="lg:col-span-6"
          titulo="Gasto por obra"
          subtitulo="Clic para filtrar todo el panel por una o varias obras"
        >
          <RankingBarras
            grupos={obrasRank}
            moneda={moneda}
            seleccion={filtros.obra}
            onToggle={(k) => toggle('obra', k)}
            color={colorDe('obra')}
            limite={10}
          />
        </TarjetaGrafico>
        <TarjetaGrafico
          className="lg:col-span-6"
          titulo="Gasto por categoría"
          subtitulo="Pasá el mouse para ver el detalle · clic para filtrar"
        >
          <GraficoDona
            grupos={categoriasRank}
            moneda={moneda}
            seleccion={filtros.categoria}
            onToggle={(k) => toggle('categoria', k)}
            color={colorDe('categoria')}
          />
        </TarjetaGrafico>
      </div>

      {/* ======================= Matriz ======================= */}
      <TarjetaGrafico
        titulo="Mapa de gasto por categoría"
        subtitulo="Qué se gastó en qué: cuanto más oscuro, más plata"
        acciones={
          <Segmentado
            ariaLabel="Filas de la matriz"
            opciones={[
              { valor: 'obra', label: 'Obras' },
              { valor: 'tipoBeneficiario', label: 'Tipo de beneficiario' },
              { valor: 'medio', label: 'Medio de pago' },
              { valor: 'cliente', label: 'Clientes' },
            ]}
            valor={filasMatriz}
            onChange={setFilasMatriz}
          />
        }
      >
        {datosMatriz && (
          <MatrizCalor
            datos={datosMatriz}
            moneda={moneda}
            etiquetaFilas={ETIQUETA_DIMENSION[filasMatriz]}
            seleccionFilas={filtros[filasMatriz]}
            seleccionColumnas={filtros.categoria}
            onFila={(k) => toggle(filasMatriz, k)}
            onColumna={(k) => toggle('categoria', k)}
            onCelda={(f, c) => {
              if (!filtros[filasMatriz].includes(f)) toggle(filasMatriz, f);
              if (!filtros.categoria.includes(c)) toggle('categoria', c);
            }}
          />
        )}
      </TarjetaGrafico>

      {/* ======================= Beneficiarios + composición ======================= */}
      <div className="grid gap-5 lg:grid-cols-12">
        <TarjetaGrafico
          className="lg:col-span-7"
          titulo="A quién se le pagó"
          subtitulo="Empleados, contratistas, proveedores y profesionales"
          acciones={
            <Segmentado
              ariaLabel="Tipo de beneficiario"
              opciones={TIPOS_BENEFICIARIO.map((t) => ({ valor: t.valor, label: t.label }))}
              valor={tipoVista}
              onChange={setTipoVista}
            />
          }
        >
          <RankingBarras
            grupos={beneficiariosRank}
            moneda={moneda}
            seleccion={filtros.beneficiario}
            onToggle={(k) => toggle('beneficiario', k)}
            color={(k) => colorDe('tipoBeneficiario')(tipoDeBenef.get(k) ?? SIN_BENEFICIARIO)}
            detalle={
              tipoVista === 'todos'
                ? (g) => dic.tipoBeneficiario.get(tipoDeBenef.get(g.clave) ?? '')
                : undefined
            }
            limite={10}
          />
        </TarjetaGrafico>
        <TarjetaGrafico
          className="lg:col-span-5"
          titulo="Cómo se pagó"
          subtitulo="Medio de pago, caja de origen y tipo de beneficiario"
        >
          <div className="space-y-5">
            <BarraComposicion
              titulo="Medio de pago"
              grupos={porDimension('medio')}
              moneda={moneda}
              seleccion={filtros.medio}
              onToggle={(k) => toggle('medio', k)}
              color={colorDe('medio')}
            />
            <BarraComposicion
              titulo="Caja"
              grupos={porDimension('caja')}
              moneda={moneda}
              seleccion={filtros.caja}
              onToggle={(k) => toggle('caja', k)}
              color={colorDe('caja')}
            />
            <BarraComposicion
              titulo="Tipo de beneficiario"
              grupos={porDimension('tipoBeneficiario')}
              moneda={moneda}
              seleccion={filtros.tipoBeneficiario}
              onToggle={(k) => toggle('tipoBeneficiario', k)}
              color={colorDe('tipoBeneficiario')}
            />
          </div>
        </TarjetaGrafico>
      </div>

      {/* ======================= Presupuesto + movimientos ======================= */}
      <div className="grid gap-5 lg:grid-cols-12">
        <TarjetaGrafico
          className="lg:col-span-5"
          titulo="Presupuesto de obras"
          subtitulo="Gastado contra monto contratado (histórico completo)"
        >
          <div className="max-h-[520px] overflow-y-auto -mx-2 px-0">
            <PresupuestoObras seleccion={filtros.obra} />
          </div>
        </TarjetaGrafico>
        <TarjetaGrafico
          className="lg:col-span-7"
          titulo="Movimientos"
          subtitulo="Los pagos que forman los gráficos de arriba"
        >
          {filtrados.length === 0 ? (
            <Vacio />
          ) : (
            <TablaMovimientos
              hechos={filtrados}
              moneda={moneda}
              dic={dic}
              onAbrir={setDetalleId}
            />
          )}
        </TarjetaGrafico>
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

function suma(hechos: Hecho[], moneda: 'ARS' | 'USD'): number {
  return hechos.reduce((a, h) => a + (moneda === 'ARS' ? h.ars : h.usd), 0);
}

function Variacion({ valor }: { valor: number | null }) {
  if (valor == null) {
    return <div className="text-[11px] text-muted mt-1">Sin datos del período anterior</div>;
  }
  const Icono = Math.abs(valor) < 0.5 ? Minus : valor > 0 ? ArrowUpRight : ArrowDownRight;
  return (
    <div className="text-[11px] text-muted mt-1 flex items-center gap-1">
      <Icono className="h-3.5 w-3.5" aria-hidden />
      <span className="num font-semibold text-foreground">
        {valor > 0 ? '+' : ''}
        {valor.toFixed(1).replace('.', ',')}%
      </span>
      vs. período anterior
    </div>
  );
}

function Kpi({
  titulo,
  icono,
  valor,
  detalle,
  valorChico,
  onClick,
}: {
  titulo: string;
  icono: React.ReactNode;
  valor: string;
  detalle: string;
  valorChico?: boolean;
  onClick?: () => void;
}) {
  const Comp = onClick ? 'button' : 'div';
  return (
    <Comp
      type={onClick ? 'button' : undefined}
      onClick={onClick}
      className={cn(
        'rounded-xl border border-border bg-card p-4 shadow-sm text-left min-w-0',
        onClick && 'hover:border-primary/40 transition-colors',
      )}
    >
      <div className="flex items-center justify-between text-xs text-muted">
        <span className="font-medium uppercase tracking-wider truncate">{titulo}</span>
        {icono}
      </div>
      <div
        className={cn(
          'font-bold num mt-1 truncate',
          valorChico ? 'text-lg leading-8' : 'text-2xl',
        )}
        title={valor}
      >
        {valor}
      </div>
      <div className="text-xs text-muted truncate" title={detalle}>
        {detalle}
      </div>
    </Comp>
  );
}
