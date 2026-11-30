import { useEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { Check, Filter, Search, X } from 'lucide-react';
import { cn } from '@/lib/utils';

/**
 * Icono de filtro al lado del nombre de una columna. Al clickearlo se
 * abre un popover flotante (React Portal + position fixed) con el input
 * del filtro. Se cierra al clickear afuera, scrollear o hacer resize.
 *
 * Si hay un filtro activo (`activo = true`), el icono se marca con el
 * color primary. Dentro del popover se puede renderear cualquier UI
 * (combos, selects, inputs date, etc.) vía `children`.
 *
 * Pensado para reemplazar las barras de filtros fijas cuando se tienen
 * muchas columnas con filtros (patrón Airtable/Linear/Notion).
 */
export function ColumnFilter({
  activo,
  children,
  title,
  onClear,
  align = 'left',
}: {
  /** True cuando hay un valor seleccionado — cambia el estilo del icono. */
  activo: boolean;
  /** Contenido del popover: los inputs del filtro. */
  children: React.ReactNode;
  /** Título mostrado arriba del popover. Ej: "Filtrar por caja". */
  title: string;
  /** Si viene, muestra un botón "Limpiar" dentro del popover. */
  onClear?: () => void;
  /** Alineación del popover respecto al botón. */
  align?: 'left' | 'right';
}) {
  const [abierto, setAbierto] = useState(false);
  const btnRef = useRef<HTMLButtonElement>(null);
  const portalRef = useRef<HTMLDivElement>(null);
  const [pos, setPos] = useState<{ top: number; left: number } | null>(null);

  const toggle = () => {
    if (!abierto && btnRef.current) {
      const rect = btnRef.current.getBoundingClientRect();
      // Ancho estimado del popover (se ajusta con min-w en el div)
      const popWidth = 260;
      const left =
        align === 'right'
          ? Math.max(8, rect.right - popWidth)
          : Math.min(window.innerWidth - popWidth - 8, rect.left);
      setPos({ top: rect.bottom + 4, left });
    }
    setAbierto((v) => !v);
  };

  useEffect(() => {
    if (!abierto) return;
    const onMouseDown = (e: MouseEvent) => {
      const t = e.target as Node;
      if (btnRef.current?.contains(t)) return;
      if (portalRef.current?.contains(t)) return;
      setAbierto(false);
    };
    // Cerrar si scrollea la página — pero NO si el scroll es interno a la
    // lista del popover (bug reportado 27/11: no podía scrollear opciones).
    const onScroll = (e: Event) => {
      const t = e.target;
      if (t instanceof Node && portalRef.current?.contains(t)) return;
      setAbierto(false);
    };
    const onResize = () => setAbierto(false);
    document.addEventListener('mousedown', onMouseDown);
    window.addEventListener('scroll', onScroll, true);
    window.addEventListener('resize', onResize);
    return () => {
      document.removeEventListener('mousedown', onMouseDown);
      window.removeEventListener('scroll', onScroll, true);
      window.removeEventListener('resize', onResize);
    };
  }, [abierto]);

  return (
    <>
      <button
        ref={btnRef}
        type="button"
        onClick={toggle}
        aria-label={title}
        title={title}
        className={cn(
          'inline-flex items-center justify-center h-5 w-5 rounded transition-colors',
          activo
            ? 'bg-primary/15 text-primary'
            : 'text-muted/60 hover:text-foreground hover:bg-muted/10',
        )}
      >
        <Filter className="h-3 w-3" />
      </button>
      {abierto &&
        pos &&
        createPortal(
          <div
            ref={portalRef}
            style={{
              position: 'fixed',
              top: pos.top,
              left: pos.left,
              minWidth: 260,
              maxWidth: 320,
              zIndex: 100,
            }}
            className="rounded-md border border-border bg-card text-foreground shadow-2xl overflow-hidden"
          >
            <div className="flex items-center justify-between gap-2 px-3 py-2 border-b border-border bg-muted/5">
              <span className="text-[11px] font-semibold uppercase tracking-wider text-muted">
                {title}
              </span>
              <button
                type="button"
                onClick={() => setAbierto(false)}
                aria-label="Cerrar"
                className="p-0.5 text-muted hover:text-foreground rounded"
              >
                <X className="h-3.5 w-3.5" />
              </button>
            </div>
            <div className="p-3 space-y-2">{children}</div>
            {onClear && activo && (
              <div className="border-t border-border px-3 py-2">
                <button
                  type="button"
                  onClick={() => {
                    onClear();
                    setAbierto(false);
                  }}
                  className="text-xs text-primary hover:underline"
                >
                  Limpiar filtro
                </button>
              </div>
            )}
          </div>,
          document.body,
        )}
    </>
  );
}

/**
 * Lista filtrable inline (buscador + lista de opciones) pensada para usar
 * ADENTRO de un popover de ColumnFilter. No usa un dropdown anidado (que
 * se cortaba al estar dentro de otro portal); la lista se renderea
 * directamente debajo del input.
 */
export function ListaFiltrable({
  options,
  value,
  onChange,
  allLabel,
  searchPlaceholder = 'Buscar…',
  emptyText = 'Sin resultados',
  maxHeight = 240,
}: {
  options: Array<{ value: string; label: string; hint?: string }>;
  value: string;
  onChange: (v: string) => void;
  /** Si viene, se muestra como primera opción (limpia el filtro). */
  allLabel?: string;
  searchPlaceholder?: string;
  emptyText?: string;
  maxHeight?: number;
}) {
  const [q, setQ] = useState('');

  const filtered = useMemo(() => {
    const items = allLabel
      ? [{ value: '', label: allLabel }, ...options]
      : options;
    if (!q.trim()) return items;
    const t = q.toLowerCase().trim();
    return items.filter((o) => {
      if (o.value === '' && allLabel) return true;
      return (
        o.label.toLowerCase().includes(t) ||
        ('hint' in o && o.hint && o.hint.toLowerCase().includes(t))
      );
    });
  }, [options, q, allLabel]);

  return (
    <div className="space-y-2">
      <div className="relative">
        <Search className="h-3.5 w-3.5 absolute left-2 top-1/2 -translate-y-1/2 text-muted" />
        <input
          type="text"
          value={q}
          onChange={(e) => setQ(e.target.value)}
          placeholder={searchPlaceholder}
          autoFocus
          className="w-full h-8 pl-7 pr-2 text-xs rounded-md border border-input bg-background focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
        />
      </div>
      <div
        className="rounded-md border border-border overflow-y-auto"
        style={{ maxHeight }}
      >
        {filtered.length === 0 ? (
          <div className="px-3 py-4 text-xs text-muted text-center">
            {emptyText}
          </div>
        ) : (
          filtered.map((o) => {
            const activo = o.value === value;
            return (
              <button
                key={o.value || '__all__'}
                type="button"
                onClick={() => onChange(o.value)}
                className={cn(
                  'w-full flex items-center justify-between gap-2 px-2.5 py-1.5 text-left text-xs transition-colors',
                  activo
                    ? 'bg-primary/10 text-primary font-medium'
                    : 'hover:bg-muted/10 text-foreground',
                )}
              >
                <span className="flex items-center gap-2 min-w-0">
                  <Check
                    className={cn(
                      'h-3 w-3 shrink-0',
                      activo ? 'opacity-100' : 'opacity-0',
                    )}
                  />
                  <span className="truncate">{o.label}</span>
                </span>
                {'hint' in o && o.hint && (
                  <span className="text-[10px] text-muted shrink-0">{o.hint}</span>
                )}
              </button>
            );
          })
        )}
      </div>
    </div>
  );
}
