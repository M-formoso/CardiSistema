import { useEffect, useState } from 'react';
import { Outlet } from 'react-router-dom';
import { Menu } from 'lucide-react';
import { Sidebar } from './Sidebar';
import { BottomNav } from './BottomNav';
import { NotificacionesCampanita } from '@/components/NotificacionesCampanita';

const LS_COLLAPSED_KEY = 'cardi:sidebar-collapsed';

export function AppLayout() {
  const [sidebarOpen, setSidebarOpen] = useState(false);
  // Reunión Dani 26/11: el sidebar se puede colapsar en desktop para ganar
  // ancho útil. Estado persistido en localStorage.
  const [collapsed, setCollapsed] = useState<boolean>(() => {
    if (typeof window === 'undefined') return false;
    return window.localStorage.getItem(LS_COLLAPSED_KEY) === '1';
  });
  useEffect(() => {
    window.localStorage.setItem(LS_COLLAPSED_KEY, collapsed ? '1' : '0');
  }, [collapsed]);

  return (
    <div className="h-screen flex bg-background overflow-hidden">
      <Sidebar
        open={sidebarOpen}
        onClose={() => setSidebarOpen(false)}
        collapsed={collapsed}
        onToggleCollapsed={() => setCollapsed((v) => !v)}
      />
      <div className="flex-1 flex flex-col min-w-0 h-full">
        {/* Header mobile — solo < md */}
        <header className="md:hidden flex items-center justify-between h-14 px-4 bg-card border-b border-border shrink-0">
          <button
            type="button"
            onClick={() => setSidebarOpen(true)}
            aria-label="Abrir menú"
            className="p-2 -ml-2 rounded-md hover:bg-muted/10 text-foreground"
          >
            <Menu className="h-5 w-5" />
          </button>
          <img src="/logo.png" alt="Cardi" className="h-8 w-auto" />
          <NotificacionesCampanita />
        </header>

        <main className="relative flex-1 overflow-y-auto p-4 sm:p-6 lg:p-8">
          {/* Campanita global en desktop — flotante arriba a la derecha */}
          <div className="hidden md:block fixed top-3 right-4 z-30">
            <NotificacionesCampanita className="bg-card border border-border shadow-sm" />
          </div>
          <Outlet />
        </main>

        {/* Barra de navegación inferior — solo mobile */}
        <BottomNav onMenu={() => setSidebarOpen(true)} />
      </div>
    </div>
  );
}
