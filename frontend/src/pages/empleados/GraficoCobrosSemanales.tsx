import { Bar, BarChart, CartesianGrid, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts';
import { ESTILO_EJE, Leyenda, TooltipGrafico } from '@/pages/reportes/analitica/comunes';
import { formatearCompacto } from '@/pages/reportes/analitica/agregaciones';

type Item = {
  aPagar: string;
  pagado: boolean;
  liquidacion: { semanaInicio: string };
};

const COLOR_PAGADO = 'var(--viz-1)';
const COLOR_PENDIENTE = 'hsl(var(--warning))';
const SEMANAS = 16;

/** "dd/MM" de una fecha contable (viene a medianoche UTC). */
function diaMes(iso: string) {
  const [, m, d] = iso.slice(0, 10).split('-');
  return `${d}/${m}`;
}

/**
 * Cuánto cobró la persona cada semana (últimas 16 con certificación),
 * separando lo pagado de lo pendiente. Varias obras en la misma semana se
 * suman en una sola barra.
 */
export function GraficoCobrosSemanales({ items }: { items: Item[] }) {
  const porSemana = new Map<string, { semana: string; pagado: number; pendiente: number }>();
  for (const it of items) {
    const k = it.liquidacion.semanaInicio.slice(0, 10);
    const row = porSemana.get(k) ?? { semana: k, pagado: 0, pendiente: 0 };
    if (it.pagado) row.pagado += Number(it.aPagar);
    else row.pendiente += Number(it.aPagar);
    porSemana.set(k, row);
  }
  const datos = [...porSemana.values()]
    .sort((a, b) => a.semana.localeCompare(b.semana))
    .slice(-SEMANAS)
    .map((r) => ({ ...r, etiqueta: `Semana del ${diaMes(r.semana)}`, corta: diaMes(r.semana) }));

  if (datos.length === 0) {
    return (
      <div className="py-4 text-sm text-muted">
        Todavía no tiene certificaciones.
      </div>
    );
  }
  const hayPendiente = datos.some((d) => d.pendiente > 0);
  const promedio = datos.reduce((a, d) => a + d.pagado + d.pendiente, 0) / datos.length;

  return (
    <div className="space-y-2">
      <div className="flex items-center justify-between gap-3 flex-wrap">
        <Leyenda
          items={[
            { clave: 'p', nombre: 'Pagado', color: COLOR_PAGADO },
            ...(hayPendiente ? [{ clave: 'q', nombre: 'Pendiente', color: COLOR_PENDIENTE }] : []),
          ]}
        />
        <span className="text-xs text-muted">
          Promedio por semana <span className="num font-medium text-foreground">{formatearCompacto(promedio, 'ARS')}</span>
        </span>
      </div>
      <div className="h-[180px]">
        <ResponsiveContainer width="100%" height="100%">
          <BarChart data={datos} margin={{ top: 4, right: 4, left: 0, bottom: 0 }} barCategoryGap="25%">
            <CartesianGrid vertical={false} stroke="hsl(var(--border))" />
            <XAxis dataKey="corta" {...ESTILO_EJE} interval="preserveStartEnd" />
            <YAxis {...ESTILO_EJE} width={64} tickFormatter={(v: number) => formatearCompacto(v, 'ARS')} />
            <Tooltip
              cursor={{ fill: 'hsl(var(--muted) / 0.08)' }}
              content={({ active, payload }) => (
                <TooltipGrafico
                  active={active}
                  payload={payload as never}
                  label={(payload?.[0]?.payload as { etiqueta?: string } | undefined)?.etiqueta}
                  moneda="ARS"
                  mostrarTotal
                />
              )}
            />
            <Bar
              dataKey="pagado"
              name="Pagado"
              stackId="a"
              fill={COLOR_PAGADO}
              radius={hayPendiente ? 0 : [4, 4, 0, 0]}
              maxBarSize={28}
            />
            <Bar
              dataKey="pendiente"
              name="Pendiente"
              stackId="a"
              fill={COLOR_PENDIENTE}
              radius={[4, 4, 0, 0]}
              maxBarSize={28}
            />
          </BarChart>
        </ResponsiveContainer>
      </div>
    </div>
  );
}
