import { useMemo } from 'react';
import { CalendarRange, X } from 'lucide-react';
import { Input } from '@/components/ui/input';
import { Combobox } from '@/components/ui/combobox';
import { cn } from '@/lib/utils';
import {
  DIMENSIONES,
  ETIQUETA_DIMENSION,
  agrupar,
  formatearCompacto,
  type Diccionario,
  type Dimension,
  type Hecho,
} from './agregaciones';
import { Segmentado } from './comunes';
import { PRESETS, rangoPreset, type EstadoPanel } from './useEstadoPanel';

/** Dimensiones con selector propio en la barra (las demás se filtran desde los gráficos). */
const SELECTORES: Array<{ dim: Dimension; placeholder: string; buscar: string }> = [
  { dim: 'obra', placeholder: 'Obra', buscar: 'Buscar obra…' },
  { dim: 'categoria', placeholder: 'Categoría', buscar: 'Buscar categoría…' },
  { dim: 'beneficiario', placeholder: 'Beneficiario', buscar: 'Buscar empleado, proveedor…' },
  { dim: 'cliente', placeholder: 'Cliente', buscar: 'Buscar cliente…' },
];

export function BarraFiltros({
  estado,
  hechosPeriodo,
  dic,
}: {
  estado: EstadoPanel;
  /** Hechos del período sin filtros: definen qué opciones tienen gasto. */
  hechosPeriodo: Hecho[];
  dic: Diccionario;
}) {
  const { desde, hasta, moneda, filtros, presetActivo } = estado;

  const opciones = useMemo(() => {
    const res = {} as Record<Dimension, Array<{ value: string; label: string; hint: string }>>;
    for (const { dim } of SELECTORES) {
      res[dim] = agrupar(hechosPeriodo, dim, moneda, dic)
        .filter((g) => !filtros[dim].includes(g.clave))
        .map((g) => ({ value: g.clave, label: g.nombre, hint: formatearCompacto(g.valor, moneda) }));
    }
    return res;
  }, [hechosPeriodo, moneda, dic, filtros]);

  const chips = DIMENSIONES.flatMap((d) =>
    filtros[d].map((clave) => ({ dim: d, clave, nombre: dic[d].get(clave) ?? 'Desconocido' })),
  );

  return (
    <div className="md:sticky md:-top-6 lg:-top-8 z-20 -mx-4 sm:-mx-6 lg:-mx-8 px-4 sm:px-6 lg:px-8 py-3 bg-background/90 backdrop-blur border-b border-border space-y-3">
      <div className="flex flex-wrap items-center gap-2">
        <div className="overflow-x-auto max-w-full">
          <Segmentado
            ariaLabel="Período"
            opciones={PRESETS}
            valor={presetActivo}
            onChange={(p) => estado.setRango(rangoPreset(p))}
          />
        </div>
        <div className="flex items-center gap-1.5">
          <CalendarRange className="h-4 w-4 text-muted hidden sm:block" aria-hidden />
          <Input
            type="date"
            aria-label="Desde"
            value={desde}
            max={hasta}
            onChange={(e) => e.target.value && estado.setRango({ desde: e.target.value, hasta })}
            className="h-8 w-[140px] text-xs"
          />
          <span className="text-xs text-muted">a</span>
          <Input
            type="date"
            aria-label="Hasta"
            value={hasta}
            min={desde}
            onChange={(e) => e.target.value && estado.setRango({ desde, hasta: e.target.value })}
            className="h-8 w-[140px] text-xs"
          />
        </div>
        <div className="ml-auto">
          <Segmentado
            ariaLabel="Moneda"
            opciones={[
              { valor: 'ARS', label: 'Pesos' },
              { valor: 'USD', label: 'Dólares' },
            ]}
            valor={moneda}
            onChange={estado.setMoneda}
          />
        </div>
      </div>

      <div className="grid grid-cols-2 lg:grid-cols-4 gap-2">
        {SELECTORES.map(({ dim, placeholder, buscar }) => (
          <Combobox
            key={dim}
            size="sm"
            options={opciones[dim]}
            value=""
            onChange={(v) => v && estado.toggle(dim, v)}
            placeholder={
              filtros[dim].length ? `${placeholder} (+${filtros[dim].length})` : `+ ${placeholder}`
            }
            searchPlaceholder={buscar}
            emptyText="Sin gastos en el período"
          />
        ))}
      </div>

      {chips.length > 0 && (
        <div className="flex flex-wrap items-center gap-1.5">
          {chips.map((c) => (
            <button
              key={`${c.dim}:${c.clave}`}
              type="button"
              onClick={() => estado.toggle(c.dim, c.clave)}
              className={cn(
                'group inline-flex items-center gap-1 rounded-full border border-primary/30 bg-primary/5',
                'pl-2.5 pr-1.5 py-0.5 text-xs hover:bg-primary/10 transition-colors',
              )}
              title="Quitar filtro"
            >
              <span className="text-muted">{ETIQUETA_DIMENSION[c.dim]}:</span>
              <span className="font-medium max-w-[180px] truncate">{c.nombre}</span>
              <X className="h-3 w-3 text-muted group-hover:text-foreground" aria-hidden />
            </button>
          ))}
          <button
            type="button"
            onClick={estado.limpiar}
            className="text-xs font-medium text-primary hover:underline ml-1"
          >
            Limpiar filtros
          </button>
        </div>
      )}
    </div>
  );
}
