import { useMemo, useState } from 'react';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table';
import { formatearMonto } from '@/lib/formatters';
import { formatearFechaCorta, type Diccionario, type Hecho, type Moneda } from './agregaciones';
import { Segmentado, Vacio } from './comunes';

type Fila = {
  movimientoId: string;
  fecha: string;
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

  const filas = useMemo(() => {
    const map = new Map<string, Fila>();
    for (const h of hechos) {
      let f = map.get(h.movimientoId);
      if (!f) {
        f = {
          movimientoId: h.movimientoId,
          fecha: h.fecha,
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
    const lista = [...map.values()];
    lista.sort((a, b) =>
      orden === 'monto' ? b.valor - a.valor : b.fecha.localeCompare(a.fecha),
    );
    return lista;
  }, [hechos, moneda, dic, orden]);

  if (filas.length === 0) return <Vacio />;

  return (
    <div className="space-y-3">
      <div className="flex items-center justify-between gap-2 flex-wrap">
        <span className="text-xs text-muted">
          {filas.length} movimiento{filas.length === 1 ? '' : 's'} · clic para ver el detalle
        </span>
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
      <div className="rounded-lg border border-border overflow-x-auto">
        <Table>
          <TableHeader>
            <TableRow>
              <TableHead>Fecha</TableHead>
              <TableHead>Beneficiario</TableHead>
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
                <TableCell className="text-xs max-w-[200px] truncate">{f.beneficiario}</TableCell>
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
    </div>
  );
}
