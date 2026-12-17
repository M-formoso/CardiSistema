import { useSearchParams } from 'react-router-dom';
import { BarChart3, Table2 } from 'lucide-react';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { PanelAnalitica } from '@/pages/reportes/analitica/PanelAnalitica';
import { VistaTablas } from '@/pages/reportes/VistaTablas';

type Vista = 'graficos' | 'tablas';

export function ReportesPage() {
  const [params, setParams] = useSearchParams();
  const vista: Vista = params.get('vista') === 'tablas' ? 'tablas' : 'graficos';

  const cambiarVista = (v: string) =>
    setParams(
      (p) => {
        const n = new URLSearchParams(p);
        if (v === 'tablas') n.set('vista', 'tablas');
        else n.delete('vista');
        return n;
      },
      { replace: true },
    );

  return (
    <div className="space-y-4">
      <div>
        <h1 className="text-2xl font-bold tracking-tight">Reportes</h1>
        <p className="text-sm text-muted">
          En qué, dónde y a quién se fue la plata. Todo se filtra con un clic, en pesos o en
          dólares.
        </p>
      </div>

      <Tabs value={vista} onValueChange={cambiarVista}>
        <TabsList>
          <TabsTrigger value="graficos" className="gap-1.5">
            <BarChart3 className="h-4 w-4" aria-hidden />
            Gráficos
          </TabsTrigger>
          <TabsTrigger value="tablas" className="gap-1.5">
            <Table2 className="h-4 w-4" aria-hidden />
            Tablas y búsqueda
          </TabsTrigger>
        </TabsList>
        <TabsContent value="graficos" className="pt-0">
          <PanelAnalitica />
        </TabsContent>
        <TabsContent value="tablas">
          <VistaTablas />
        </TabsContent>
      </Tabs>
    </div>
  );
}
