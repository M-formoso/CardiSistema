import { useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { MoreHorizontal } from 'lucide-react';
import { cn } from '@/lib/utils';

export type AccionMenu = {
  label: string;
  icon?: React.ComponentType<{ className?: string }>;
  onClick: () => void;
  peligro?: boolean;
};

/**
 * Botón "⋯" con las acciones secundarias de una fila (editar, desactivar…).
 * El menú va en un portal con posición fija para que no lo recorte el
 * overflow de la tabla. No propaga el clic a la fila.
 */
export function MenuAcciones({ acciones, etiqueta = 'Más acciones' }: { acciones: AccionMenu[]; etiqueta?: string }) {
  const [pos, setPos] = useState<{ top: number; right: number } | null>(null);
  const btn = useRef<HTMLButtonElement>(null);
  const menu = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!pos) return;
    const cerrar = (e: Event) => {
      const t = e.target as Node;
      if (btn.current?.contains(t) || menu.current?.contains(t)) return;
      setPos(null);
    };
    const esc = (e: KeyboardEvent) => e.key === 'Escape' && setPos(null);
    const scroll = () => setPos(null);
    document.addEventListener('mousedown', cerrar);
    document.addEventListener('keydown', esc);
    window.addEventListener('scroll', scroll, true);
    window.addEventListener('resize', scroll);
    return () => {
      document.removeEventListener('mousedown', cerrar);
      document.removeEventListener('keydown', esc);
      window.removeEventListener('scroll', scroll, true);
      window.removeEventListener('resize', scroll);
    };
  }, [pos]);

  return (
    <>
      <button
        ref={btn}
        type="button"
        aria-label={etiqueta}
        aria-haspopup="menu"
        aria-expanded={!!pos}
        onClick={(e) => {
          e.stopPropagation();
          if (pos) return setPos(null);
          const r = e.currentTarget.getBoundingClientRect();
          setPos({ top: r.bottom + 4, right: window.innerWidth - r.right });
        }}
        className="h-8 w-8 inline-flex items-center justify-center rounded-md text-muted hover:text-foreground hover:bg-muted/10 transition-colors"
      >
        <MoreHorizontal className="h-4 w-4" />
      </button>
      {pos &&
        createPortal(
          <div
            ref={menu}
            role="menu"
            style={{ position: 'fixed', top: pos.top, right: pos.right, zIndex: 100 }}
            className="min-w-[170px] rounded-md border border-border bg-card text-foreground shadow-xl py-1"
            onClick={(e) => e.stopPropagation()}
          >
            {acciones.map((a) => (
              <button
                key={a.label}
                type="button"
                role="menuitem"
                onClick={() => {
                  setPos(null);
                  a.onClick();
                }}
                className={cn(
                  'w-full flex items-center gap-2 px-3 py-2 text-sm text-left hover:bg-muted/10',
                  a.peligro && 'text-danger',
                )}
              >
                {a.icon && <a.icon className="h-4 w-4 shrink-0" />}
                {a.label}
              </button>
            ))}
          </div>,
          document.body,
        )}
    </>
  );
}

/** Círculo con las iniciales de una persona. */
export function Iniciales({ nombre, className }: { nombre: string; className?: string }) {
  // Lo que va entre paréntesis es una aclaración ("Pablo (Rialto)"): no cuenta.
  const partes = nombre
    .replace(/\(.*?\)/g, ' ')
    .split(/[^\p{L}]+/u)
    .filter(Boolean);
  const txt = ((partes[0]?.[0] ?? '') + (partes.length > 1 ? partes[partes.length - 1][0] : '')).toUpperCase();
  return (
    <span
      aria-hidden
      className={cn(
        'h-8 w-8 shrink-0 rounded-full bg-primary/10 text-primary text-xs font-semibold flex items-center justify-center',
        className,
      )}
    >
      {txt || '·'}
    </span>
  );
}
