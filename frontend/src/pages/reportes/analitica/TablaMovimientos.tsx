import { useMemo, useState } from 'react';
import { Search, X } from 'lucide-react';
import { Input } from '@/components/ui/input';
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '@/components/ui/table';
import { formatearMonto } from '@/lib/formatters';
import { formatearFechaCorta, type Diccionario, type Hecho, type Moneda } from './agregaciones';
import { Segmentado, Vacio } from './comunes';

type Fila = {
  movimientoId: string;
  fecha: string;
  descripcion: string | null;
  beneficiario: string;
  categoria: string;
  obras: string[];
  valor: number;
};

/**
 * Movimientos que componen lo que muestran los gráficos (vista de tabla de
 * los mismos datos). Un egreso repartido entre varias obras muestra solo la
 * parte que entra en el filtro.
 */
export function TablaMovimientos({
  hechos,
  moneda,
  dic,
  onAbrir,
}: {
  hechos: Hecho[];
  moneda: Moneda;
  dic: Diccionario;
  onAbrir: (movimientoId: string) => void;
}) {
  const [orden, setOrden] = useState<'monto' | 'fecha'>('monto');
  const [limite, setLimite] = useState(25);
  const [busqueda, setBusqueda] = useState('');

  const filas = useMemo(() => {
    const map = new Map<string, Fila>();
    for (const h of hechos) {
      let f = map.get(h.movimientoId);
      if (!f) {
        f = {
          movimientoId: h.movimientoId,
          fecha: h.fecha,
          descripcion: h.descripcion,
          beneficiario: dic.beneficiario.get(h.claves.beneficiario) ?? '—',
          categoria: dic.categoria.get(h.claves.categoria) ?? '—',
          obras: [],
          valor: 0,
        };
        map.set(h.movimientoId, f);
      }
      f.obras.push(dic.obra.get(h.claves.obra) ?? '—');
      f.valor += moneda === 'ARS' ? h.ars : h.usd;
    }
    const q = normalizar(busqueda.trim());
    const lista = [...map.values()].filter(
      (f) =>
        !q ||
        normalizar(
          [f.descripcion ?? '', f.beneficiario, f.categoria, ...f.obras].join(' '),
        ).includes(q),
    );
    lista.sort((a, b) => (orden === 'monto' ? b.valor - a.valor : b.fecha.localeCompare(a.fecha)));
    return lista;
  }, [hechos, moneda, dic, orden, busqueda]);

  return (
    <div className="space-y-3">
      <div className="flex items-center justify-between gap-2 flex-wrap">
        <div className="relative flex-1 min-w-[200px] max-w-sm">
          <Search
            className="h-3.5 w-3.5 absolute left-2.5 top-1/2 -translate-y-1/2 text-muted"
            aria-hidden
          />
          <Input
            value={busqueda}
            onChange={(e) => {
              setBusqueda(e.target.value);
              setLimite(25);
            }}
            placeholder="Buscar por descripción, beneficiario, obra…"
            aria-label="Buscar movimientos"
            className="h-8 pl-8 pr-7 text-xs"
          />
          {busqueda && (
            <button
              type="button"
              onClick={() => setBusqueda('')}
              aria-label="Borrar búsqueda"
              className="absolute right-2 top-1/2 -translate-y-1/2 text-muted hover:text-foreground"
            >
              <X className="h-3.5 w-3.5" />
            </button>
          )}
        </div>
        <Segmentado
          ariaLabel="Orden"
          opciones={[
            { valor: 'monto', label: 'Mayor monto' },
            { valor: 'fecha', label: 'Más recientes' },
          ]}
          valor={orden}
          onChange={setOrden}
        />
      </div>
      <p className="text-xs text-muted">
        {filas.length} movimiento{filas.length === 1 ? '' : 's'}
        {busqueda ? ` con "${busqueda.trim()}"` : ''} · clic para ver el detalle
      </p>
      {filas.length === 0 ? (
        <Vacio texto="Ningún movimiento coincide con la búsqueda." />
      ) : (
        <>
          <div className="rounded-lg border border-border overflow-x-auto">
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>Fecha</TableHead>
                  <TableHead>Beneficiario / descripción</TableHead>
                  <TableHead>Categoría</TableHead>
                  <TableHead>Obra(s)</TableHead>
                  <TableHead className="text-right">Monto ({moneda})</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {filas.slice(0, limite).map((f) => (
                  <TableRow
                    key={f.movimientoId}
                    className="cursor-pointer"
                    onClick={() => onAbrir(f.movimientoId)}
                  >
                    <TableCell className="num text-xs whitespace-nowrap">
                      {formatearFechaCorta(f.fecha)}
                    </TableCell>
                    <TableCell className="text-xs max-w-[240px]">
                      <div className="truncate">{f.beneficiario}</div>
                      {f.descripcion && (
                        <div className="truncate text-[11px] text-muted" title={f.descripcion}>
                          {f.descripcion}
                        </div>
                      )}
                    </TableCell>
                    <TableCell className="text-xs text-muted">{f.categoria}</TableCell>
                    <TableCell className="text-xs max-w-[220px] truncate">
                      {f.obras.length > 2 ? `${f.obras.length} obras` : f.obras.join(', ')}
                    </TableCell>
                    <TableCell className="num text-right font-medium whitespace-nowrap">
                      {formatearMonto(f.valor, moneda)}
                    </TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          </div>
          {filas.length > limite && (
            <button
              type="button"
              onClick={() => setLimite((l) => l + 50)}
              className="text-xs font-medium text-primary hover:underline"
            >
              Mostrar 50 más ({filas.length - limite} restantes)
            </button>
          )}
        </>
      )}
    </div>
  );
}

/** Minúsculas y sin tildes, para buscar "albanileria" y encontrar "Albañilería". */
function normalizar(s: string): string {
  return s
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '');
}
