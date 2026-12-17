import { useCallback, useMemo } from 'react';
import { useSearchParams } from 'react-router-dom';
import { DIMENSIONES, FILTROS_VACIOS, type Dimension, type Filtros, type Moneda } from './agregaciones';
import { hoyContable } from '@cardi/shared';

/** Inicio de los datos del sistema (la migración arranca el 01/01/2026). */
export const INICIO_DATOS = '2026-01-01';

/** Claves cortas para la URL. */
const PARAM: Record<Dimension, string> = {
  obra: 'obra',
  categoria: 'cat',
  beneficiario: 'ben',
  tipoBeneficiario: 'tb',
  medio: 'medio',
  caja: 'caja',
  cliente: 'cli',
};

/** Hoy en Córdoba ("YYYY-MM-DD"), sin depender de la zona del navegador. */
export function hoyIso(): string {
  return hoyContable();
}

export type Preset = 'mes' | 'mesAnterior' | 'tresMeses' | 'anio' | 'doceMeses' | 'todo';

export const PRESETS: Array<{ valor: Preset; label: string }> = [
  { valor: 'mes', label: 'Este mes' },
  { valor: 'mesAnterior', label: 'Mes pasado' },
  { valor: 'tresMeses', label: '3 meses' },
  { valor: 'doceMeses', label: '12 meses' },
  { valor: 'anio', label: 'Este año' },
  { valor: 'todo', label: 'Todo' },
];

export function rangoPreset(p: Preset, hoy = hoyIso()): { desde: string; hasta: string } {
  const [y, m] = hoy.split('-').map(Number);
  const pad = (n: number) => String(n).padStart(2, '0');
  const primero = (yy: number, mm: number) => {
    const d = new Date(Date.UTC(yy, mm - 1, 1));
    return d.toISOString().slice(0, 10);
  };
  const ultimo = (yy: number, mm: number) => new Date(Date.UTC(yy, mm, 0)).toISOString().slice(0, 10);
  switch (p) {
    case 'mes':
      return { desde: `${y}-${pad(m)}-01`, hasta: hoy };
    case 'mesAnterior':
      return { desde: primero(y, m - 1), hasta: ultimo(y, m - 1) };
    case 'tresMeses':
      return { desde: primero(y, m - 2), hasta: hoy };
    case 'doceMeses':
      return { desde: primero(y, m - 11), hasta: hoy };
    case 'anio':
      return { desde: `${y}-01-01`, hasta: hoy };
    case 'todo':
      return { desde: INICIO_DATOS, hasta: hoy };
  }
}

export function useEstadoPanel() {
  const [params, setParams] = useSearchParams();
  const porDefecto = rangoPreset('anio');

  const desde = params.get('desde') ?? porDefecto.desde;
  const hasta = params.get('hasta') ?? porDefecto.hasta;
  const moneda: Moneda = params.get('mon') === 'USD' ? 'USD' : 'ARS';

  const clavesFiltro = DIMENSIONES.map((d) => params.get(PARAM[d]) ?? '').join('|');
  const filtros = useMemo<Filtros>(() => {
    const partes = clavesFiltro.split('|');
    const f = { ...FILTROS_VACIOS };
    DIMENSIONES.forEach((d, i) => {
      f[d] = partes[i] ? partes[i].split(',').filter(Boolean) : [];
    });
    return f;
  }, [clavesFiltro]);

  const actualizar = useCallback(
    (cambios: Record<string, string | null>, opts: { historial?: boolean } = {}) => {
      setParams(
        (p) => {
          const n = new URLSearchParams(p);
          for (const [k, v] of Object.entries(cambios)) {
            if (v == null || v === '') n.delete(k);
            else n.set(k, v);
          }
          return n;
        },
        { replace: !opts.historial },
      );
    },
    [setParams],
  );

  const setRango = useCallback(
    (r: { desde: string; hasta: string }, historial = false) =>
      actualizar({ desde: r.desde, hasta: r.hasta }, { historial }),
    [actualizar],
  );

  const setMoneda = useCallback(
    (m: Moneda) => actualizar({ mon: m === 'USD' ? 'USD' : null }),
    [actualizar],
  );

  const setFiltro = useCallback(
    (d: Dimension, valores: string[]) => actualizar({ [PARAM[d]]: valores.join(',') || null }),
    [actualizar],
  );

  const toggle = useCallback(
    (d: Dimension, clave: string) => {
      const actual = filtros[d];
      setFiltro(
        d,
        actual.includes(clave) ? actual.filter((x) => x !== clave) : [...actual, clave],
      );
    },
    [filtros, setFiltro],
  );

  const limpiar = useCallback(
    () =>
      actualizar(Object.fromEntries(DIMENSIONES.map((d) => [PARAM[d], null])) as Record<
        string,
        null
      >),
    [actualizar],
  );

  const presetActivo = PRESETS.find((p) => {
    const r = rangoPreset(p.valor);
    return r.desde === desde && r.hasta === hasta;
  })?.valor;

  return {
    desde,
    hasta,
    moneda,
    filtros,
    presetActivo,
    setRango,
    setMoneda,
    setFiltro,
    toggle,
    limpiar,
  };
}

export type EstadoPanel = ReturnType<typeof useEstadoPanel>;
