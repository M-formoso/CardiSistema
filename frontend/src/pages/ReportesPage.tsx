import { PanelAnalitica } from '@/pages/reportes/analitica/PanelAnalitica';

export function ReportesPage() {
  return (
    <div className="space-y-4">
      <div>
        <h1 className="text-2xl font-bold tracking-tight">Reportes</h1>
        <p className="text-sm text-muted">
          En qué, dónde y a quién se fue la plata. Todo se filtra con un clic, en pesos o en
          dólares.
        </p>
      </div>
      <PanelAnalitica />
    </div>
  );
}
