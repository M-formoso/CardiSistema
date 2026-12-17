import {
  Area,
  AreaChart,
  Bar,
  BarChart,
  CartesianGrid,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import {
  COLOR_OTROS,
  OTROS,
  formatearCompacto,
  type FilaSerie,
  type Grupo,
  type Moneda,
} from './agregaciones';
import { ESTILO_EJE, Leyenda, TooltipGrafico, Vacio } from './comunes';

export function GraficoEvolucion({
  filas,
  series,
  moneda,
  acumulado,
  color,
  onClickBucket,
}: {
  filas: FilaSerie[];
  series: Grupo[];
  moneda: Moneda;
  acumulado: boolean;
  /** Color por clave de serie; null = una sola serie (primario). */
  color: ((clave: string) => string) | null;
  onClickBucket?: (clave: string) => void;
}) {
  const hayDatos = filas.some((f) => f.total !== 0);
  if (!hayDatos) return <Vacio />;

  const colorDe = (k: string) =>
    !color ? 'hsl(var(--primary))' : k === OTROS ? COLOR_OTROS : color(k);
  const ejeY = (v: number) => formatearCompacto(v, moneda);
  const muchas = filas.length > 40;
  const leyenda =
    series.length > 1
      ? series.map((s) => ({ clave: s.clave, nombre: s.nombre, color: colorDe(s.clave) }))
      : null;

  const comunes = {
    data: filas,
    margin: { top: 8, right: 8, left: 0, bottom: 0 },
  };
  const grid = <CartesianGrid vertical={false} stroke="hsl(var(--border))" />;
  const x = (
    <XAxis
      dataKey="etiqueta"
      {...ESTILO_EJE}
      minTickGap={16}
      interval="preserveStartEnd"
      tickMargin={8}
    />
  );
  const y = <YAxis {...ESTILO_EJE} width={84} tickFormatter={ejeY} />;
  const tooltip = (
    <Tooltip
      cursor={{ fill: 'hsl(var(--muted) / 0.08)', stroke: 'hsl(var(--muted) / 0.4)' }}
      content={<TooltipGrafico moneda={moneda} mostrarTotal />}
    />
  );

  return (
    <div className="space-y-3">
      <div className="h-[300px]">
        <ResponsiveContainer width="100%" height="100%">
          {acumulado ? (
            <AreaChart {...comunes}>
              {grid}
              {x}
              {y}
              {tooltip}
              {series.map((s) => (
                <Area
                  key={s.clave}
                  type="monotone"
                  dataKey={s.clave}
                  name={s.nombre}
                  stackId="1"
                  stroke={colorDe(s.clave)}
                  strokeWidth={2}
                  fill={colorDe(s.clave)}
                  fillOpacity={series.length > 1 ? 0.55 : 0.15}
                  animationDuration={500}
                />
              ))}
            </AreaChart>
          ) : (
            <BarChart
              {...comunes}
              barCategoryGap={muchas ? 1 : '18%'}
              onClick={(e: { activePayload?: Array<{ payload?: FilaSerie }> } | null) => {
                const clave = e?.activePayload?.[0]?.payload?.clave;
                if (clave && onClickBucket) onClickBucket(clave);
              }}
              className={onClickBucket ? 'cursor-pointer' : undefined}
            >
              {grid}
              {x}
              {y}
              {tooltip}
              {series.map((s, i) => (
                <Bar
                  key={s.clave}
                  dataKey={s.clave}
                  name={s.nombre}
                  stackId="1"
                  fill={colorDe(s.clave)}
                  stroke="hsl(var(--card))"
                  strokeWidth={series.length > 1 ? 1 : 0}
                  radius={i === series.length - 1 ? [4, 4, 0, 0] : 0}
                  maxBarSize={56}
                  animationDuration={500}
                />
              ))}
            </BarChart>
          )}
        </ResponsiveContainer>
      </div>
      {leyenda && <Leyenda items={leyenda} />}
    </div>
  );
}
