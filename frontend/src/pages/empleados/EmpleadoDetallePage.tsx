import { useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useNavigate, useParams, Link } from 'react-router-dom';
import { toast } from 'sonner';
import {
  ArrowLeft,
  Loader2,
  Printer,
  TrendingUp,
  Briefcase,
  HardHat,
  Phone,
  StickyNote,
  Fingerprint,
  Building2,
  CalendarDays,
  DollarSign,
} from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Badge } from '@/components/ui/badge';
import { MoneyInput } from '@/components/ui/money-input';
import { Textarea } from '@/components/ui/textarea';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table';
import { empleadosService } from '@/services/empleadosService';
import { prestamosEmpleadosService } from '@/services/prestamosEmpleadosService';
import { formatearFecha, formatearMonto } from '@/lib/formatters';
import { ActualizarJornalDialog } from './ActualizarJornalDialog';
import { GraficoCobrosSemanales } from './GraficoCobrosSemanales';
import { obrasService } from '@/services/obrasService';
import { Iniciales } from '@/components/ui/menu-acciones';

export function EmpleadoDetallePage() {
  const { id } = useParams<{ id: string }>();
  const nav = useNavigate();
  const qc = useQueryClient();
  const [actualizarJornalOpen, setActualizarJornalOpen] = useState(false);
  const [nuevoPrestamoOpen, setNuevoPrestamoOpen] = useState(false);

  const { data: emp, isLoading } = useQuery({
    queryKey: ['empleado', id],
    queryFn: () => empleadosService.get(id!),
    enabled: !!id,
  });

  const { data: jornales = [] } = useQuery({
    queryKey: ['empleado-jornales', id],
    queryFn: () => empleadosService.historialJornales(id!),
    enabled: !!id,
  });

  const { data: prestamos = [] } = useQuery({
    queryKey: ['empleado-prestamos', id],
    queryFn: () => empleadosService.prestamosDe(id!),
    enabled: !!id,
  });

  const { data: liquidaciones = [] } = useQuery({
    queryKey: ['empleado-liquidaciones', id],
    queryFn: () => empleadosService.liquidacionesDe(id!),
    enabled: !!id,
  });

  const { data: obras = [] } = useQuery({
    queryKey: ['obras', 'todas'],
    queryFn: () => obrasService.list(),
  });

  if (isLoading || !emp) {
    return (
      <div className="text-muted">
        <Loader2 className="inline h-4 w-4 animate-spin mr-2" />
        Cargando ficha…
      </div>
    );
  }

  const legajo = emp.legajo;
  const obraActual = obras.find((o) => o.id === legajo?.obraActualId);
  const totalCobrado = liquidaciones
    .filter((l) => l.pagado)
    .reduce((acc, l) => acc + Number(l.aPagar), 0);
  const totalPendiente = liquidaciones
    .filter((l) => !l.pagado)
    .reduce((acc, l) => acc + Number(l.aPagar), 0);
  const saldoPrestamos = prestamos
    .filter((p) => p.estado === 'VIGENTE')
    .reduce((acc, p) => acc + Number(p.saldoPendiente), 0);

  return (
    <div className="space-y-5">
      <Button variant="ghost" size="sm" onClick={() => nav('/empleados')}>
        <ArrowLeft className="h-4 w-4 mr-1" />
        Volver
      </Button>

      <div className="flex items-start justify-between gap-4 flex-wrap">
        <div className="flex items-center gap-4 min-w-0">
          <Iniciales nombre={emp.nombre} className="h-14 w-14 text-lg" />
          <div className="min-w-0">
          <div className="flex items-center gap-2 flex-wrap">
            <h1 className="text-2xl font-bold tracking-tight">{emp.nombre}</h1>
            <Badge variant={emp.activo ? 'success' : 'muted'}>
              {emp.activo ? 'Activo' : 'Inactivo'}
            </Badge>
            {legajo?.situacionFiscal && (
              <Badge variant={legajo.situacionFiscal === 'BLANCO' ? 'success' : 'muted'}>
                {legajo.situacionFiscal === 'BLANCO' ? 'Declarado' : 'No declarado'}
              </Badge>
            )}
          </div>
          <p className="text-sm text-muted mt-1">
            {legajo?.categoria?.nombre ?? 'Sin categoría'}
            {legajo?.empresa ? ` · ${legajo.empresa.nombre}` : ''}
            {obraActual ? ` · ${obraActual.nombre}` : ''}
          </p>
          </div>
        </div>
        <div className="flex gap-2 flex-wrap">
          <Button
            variant="outline"
            onClick={async () => {
              try {
                const blob = await empleadosService.pdfFichaBlob(id!);
                const url = URL.createObjectURL(blob);
                window.open(url, '_blank');
                setTimeout(() => URL.revokeObjectURL(url), 30_000);
              } catch {
                toast.error('No se pudo generar el PDF');
              }
            }}
            title="Imprimir ficha de este empleado"
          >
            <Printer className="h-4 w-4 mr-1" />
            Imprimir ficha
          </Button>
          <Button variant="outline" onClick={() => setActualizarJornalOpen(true)}>
            <TrendingUp className="h-4 w-4 mr-1" />
            Jornales y actualizaciones
          </Button>
          <Button onClick={() => setNuevoPrestamoOpen(true)}>
            <DollarSign className="h-4 w-4 mr-1" />
            Nuevo préstamo / adelanto
          </Button>
        </div>
      </div>

      {/* Resumen rápido */}
      <div className="grid grid-cols-2 md:grid-cols-4 gap-3">
        <JornalCard
          jornal={legajo?.jornal ?? null}
          valorHoraExtra={legajo?.valorHoraExtra ?? null}
        />
        <StatCard
          label="Total cobrado"
          valor={formatearMonto(totalCobrado, 'ARS')}
          sub={`${liquidaciones.filter((l) => l.pagado).length} recibo(s)`}
        />
        <StatCard
          label="Pendiente de pago"
          valor={formatearMonto(totalPendiente, 'ARS')}
          sub={`${liquidaciones.filter((l) => !l.pagado).length} recibo(s)`}
          highlight={totalPendiente > 0 ? 'warning' : undefined}
        />
        <StatCard
          label="Saldo préstamos"
          valor={formatearMonto(saldoPrestamos, 'ARS')}
          sub={`${prestamos.filter((p) => p.estado === 'VIGENTE').length} vigente(s)`}
          highlight={saldoPrestamos > 0 ? 'warning' : undefined}
        />
      </div>

      <div className="rounded-lg border border-border bg-card p-4 space-y-2">
        <h2 className="text-sm font-semibold">Cobrado por semana</h2>
        <GraficoCobrosSemanales items={liquidaciones} />
      </div>

      <Tabs defaultValue="datos">
        <TabsList>
          <TabsTrigger value="datos">Datos del legajo</TabsTrigger>
          <TabsTrigger value="jornales">Historial de jornales</TabsTrigger>
          <TabsTrigger value="prestamos">Préstamos ({prestamos.length})</TabsTrigger>
          <TabsTrigger value="liquidaciones">Liquidaciones ({liquidaciones.length})</TabsTrigger>
        </TabsList>

        <TabsContent value="datos" className="space-y-3">
          <DatosLegajo
            datos={[
              { icon: Fingerprint, label: 'DNI', value: legajo?.dni },
              { icon: Fingerprint, label: 'CUIT / CUIL', value: emp.cuitCuil },
              { icon: Building2, label: 'Empresa', value: legajo?.empresa?.nombre },
              { icon: Briefcase, label: 'Categoría', value: legajo?.categoria?.nombre },
              {
                icon: CalendarDays,
                label: 'Fecha de ingreso',
                value: legajo?.fechaIngreso ? formatearFechaContable(legajo.fechaIngreso) : null,
              },
              { icon: HardHat, label: 'Obra actual', value: obraActual?.nombre },
              { icon: Phone, label: 'Contacto', value: emp.contacto },
              { icon: StickyNote, label: 'Observaciones', value: legajo?.observaciones ?? emp.observaciones },
            ]}
          />
          {emp.aliases && emp.aliases.length > 0 && (
            <div className="rounded-lg border border-border bg-card p-4">
              <div className="text-xs text-muted mb-2">
                Alias (nombres como aparecen en las planillas)
              </div>
              <div className="flex gap-2 flex-wrap">
                {emp.aliases.map((a) => (
                  <Badge key={a.id} variant="muted">
                    {a.alias}
                  </Badge>
                ))}
              </div>
            </div>
          )}
        </TabsContent>

        <TabsContent value="jornales">
          <div className="rounded-lg border border-border bg-card">
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>Vigente desde</TableHead>
                  <TableHead className="text-right">Jornal</TableHead>
                  <TableHead className="text-right">Hora extra</TableHead>
                  <TableHead>Motivo</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {jornales.length === 0 && (
                  <TableRow>
                    <TableCell colSpan={4} className="text-center text-muted py-6">
                      Sin cambios de jornal registrados.
                    </TableCell>
                  </TableRow>
                )}
                {jornales.map((h) => (
                  <TableRow key={h.id}>
                    <TableCell>{formatearFecha(h.vigenteDesde)}</TableCell>
                    <TableCell className="num text-right font-medium">
                      {formatearMonto(h.jornal, 'ARS')}
                    </TableCell>
                    <TableCell className="num text-right text-xs">
                      {h.valorHoraExtra ? formatearMonto(h.valorHoraExtra, 'ARS') : '—'}
                    </TableCell>
                    <TableCell className="text-sm text-muted">{h.motivo ?? '—'}</TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          </div>
        </TabsContent>

        <TabsContent value="prestamos">
          <div className="rounded-lg border border-border bg-card">
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>Fecha</TableHead>
                  <TableHead className="text-right">Monto</TableHead>
                  <TableHead className="text-right">Saldo pendiente</TableHead>
                  <TableHead>Estado</TableHead>
                  <TableHead>Observaciones</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {prestamos.length === 0 && (
                  <TableRow>
                    <TableCell colSpan={5} className="text-center text-muted py-6">
                      Sin préstamos registrados.
                    </TableCell>
                  </TableRow>
                )}
                {prestamos.map((p) => (
                  <TableRow key={p.id}>
                    <TableCell>{formatearFecha(p.fecha)}</TableCell>
                    <TableCell className="num text-right">
                      {formatearMonto(p.monto, 'ARS')}
                    </TableCell>
                    <TableCell className="num text-right font-medium">
                      {formatearMonto(p.saldoPendiente, 'ARS')}
                    </TableCell>
                    <TableCell>
                      <Badge
                        variant={
                          p.estado === 'VIGENTE'
                            ? 'warning'
                            : p.estado === 'SALDADO'
                              ? 'success'
                              : 'muted'
                        }
                      >
                        {p.estado}
                      </Badge>
                    </TableCell>
                    <TableCell className="text-sm text-muted">{p.observaciones ?? '—'}</TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          </div>
        </TabsContent>

        <TabsContent value="liquidaciones">
          <div className="rounded-lg border border-border bg-card">
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>Semana</TableHead>
                  <TableHead>Obra</TableHead>
                  <TableHead className="text-right">Subtotal</TableHead>
                  <TableHead className="text-right">A pagar</TableHead>
                  <TableHead>Estado</TableHead>
                  <TableHead></TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {liquidaciones.length === 0 && (
                  <TableRow>
                    <TableCell colSpan={6} className="text-center text-muted py-6">
                      Sin liquidaciones.
                    </TableCell>
                  </TableRow>
                )}
                {liquidaciones.map((li) => (
                  <TableRow key={li.id}>
                    <TableCell className="text-sm">
                      {formatearFecha(li.liquidacion.semanaInicio)} →{' '}
                      {formatearFecha(li.liquidacion.semanaFin)}
                    </TableCell>
                    <TableCell className="text-sm">{li.liquidacion.obra.nombre}</TableCell>
                    <TableCell className="num text-right text-xs">
                      {formatearMonto(li.subtotal, 'ARS')}
                    </TableCell>
                    <TableCell className="num text-right font-medium">
                      {formatearMonto(li.aPagar, 'ARS')}
                    </TableCell>
                    <TableCell>
                      {li.pagado ? (
                        <Badge variant="success">Pagado</Badge>
                      ) : (
                        <Badge variant="warning">Pendiente</Badge>
                      )}
                    </TableCell>
                    <TableCell>
                      <Link to={`/liquidaciones/${li.liquidacion.id}`}>
                        <Button variant="outline" size="sm">
                          Abrir
                        </Button>
                      </Link>
                    </TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          </div>
        </TabsContent>
      </Tabs>

      {actualizarJornalOpen && (
        <ActualizarJornalDialog
          empleadoId={emp.id}
          jornalActual={legajo?.jornal ?? null}
          valorHoraExtraActual={legajo?.valorHoraExtra ?? null}
          onClose={() => setActualizarJornalOpen(false)}
          onSaved={() => {
            qc.invalidateQueries({ queryKey: ['empleado', id] });
            qc.invalidateQueries({ queryKey: ['empleado-jornales', id] });
          }}
        />
      )}

      {nuevoPrestamoOpen && (
        <NuevoPrestamoDialog
          empleadoId={emp.id}
          empleadoNombre={emp.nombre}
          onClose={() => setNuevoPrestamoOpen(false)}
          onSaved={() => {
            qc.invalidateQueries({ queryKey: ['empleado-prestamos', id] });
          }}
        />
      )}
    </div>
  );
}

function StatCard({
  label,
  valor,
  sub,
  highlight,
}: {
  label: string;
  valor: string;
  sub?: string;
  highlight?: 'warning';
}) {
  return (
    <div className="rounded-lg border border-border bg-card p-4">
      <div className="text-xs text-muted">{label}</div>
      <div className={`text-lg font-bold num ${highlight === 'warning' ? 'text-warning' : ''}`}>
        {valor}
      </div>
      {sub && <div className="text-xs text-muted mt-1">{sub}</div>}
    </div>
  );
}

/**
 * Card del jornal + hora extra con indicador de modo (automático / manual) y
 * botón "Editar" que abre el dialog de configuración.
 *
 * Determinación del modo: si `valorHoraExtra` coincide con `jornal/8` se
 * considera automático; cualquier otro valor es un override manual. Si el
 * jornal está vacío, no se puede evaluar — se muestra "—".
 */
function JornalCard({
  jornal,
  valorHoraExtra,
}: {
  jornal: string | null;
  valorHoraExtra: string | null;
}) {
  const jornalNum = jornal ? Number(jornal) : 0;
  const heNum = valorHoraExtra ? Number(valorHoraExtra) : 0;
  const esperadoAuto = jornalNum > 0 ? jornalNum / 8 : 0;
  // Tolerancia de 0.01 por redondeo de 2 decimales.
  const esManual = jornalNum > 0 && Math.abs(heNum - esperadoAuto) > 0.01;

  return (
    <div className="rounded-lg border border-border bg-card p-4">
      <div className="text-xs text-muted">Jornal actual</div>
      <div className="text-lg font-bold num">
        {jornal ? formatearMonto(jornal, 'ARS') : '—'}
      </div>
      {jornal && (
        <div className="mt-2 text-xs">
          <div className="text-muted">
            Hora extra{' '}
            <span className="font-semibold text-foreground">
              {formatearMonto(valorHoraExtra ?? 0, 'ARS')}
            </span>
          </div>
          <div className="mt-0.5">
            {esManual ? (
              <Badge variant="warning">Valor manual</Badge>
            ) : (
              <span className="text-muted">Automático (jornal / 8)</span>
            )}
          </div>
          <div className="mt-1 text-[11px] text-muted">
            Se edita desde "Jornales y actualizaciones".
          </div>
        </div>
      )}
    </div>
  );
}

/** "dd/MM/yyyy" de una fecha contable (@db.Date, llega a medianoche UTC). */
function formatearFechaContable(iso: string) {
  const [y, m, d] = iso.slice(0, 10).split('-');
  return `${d}/${m}/${y}`;
}

type DatoLegajo = {
  icon: React.ComponentType<{ className?: string }>;
  label: string;
  value?: string | null;
};

/**
 * Datos del legajo: muestra solo los cargados y junta los vacíos en una
 * línea al pie, en lugar de una grilla llena de guiones.
 */
function DatosLegajo({ datos }: { datos: DatoLegajo[] }) {
  const cargados = datos.filter((d) => d.value && d.value.trim());
  const faltan = datos.filter((d) => !d.value || !d.value.trim());
  return (
    <div className="rounded-lg border border-border bg-card p-4 space-y-3">
      {cargados.length > 0 ? (
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-x-8 gap-y-3 text-sm">
          {cargados.map(({ icon: Icon, label, value }) => (
            <div key={label} className="flex items-start gap-2">
              <Icon className="h-4 w-4 text-muted mt-0.5 shrink-0" />
              <div className="min-w-0">
                <div className="text-xs text-muted">{label}</div>
                <div className="break-words">{value}</div>
              </div>
            </div>
          ))}
        </div>
      ) : (
        <p className="text-sm text-muted">El legajo no tiene datos cargados.</p>
      )}
      {faltan.length > 0 && (
        <p className="text-xs text-muted border-t border-border pt-2">
          Sin cargar: {faltan.map((d) => d.label).join(', ')}. Se completan desde Empleados, con
          Editar datos.
        </p>
      )}
    </div>
  );
}

/**
 * Cargar un préstamo / adelanto a un empleado SIN generar movimiento en caja.
 * Pensado para registrar saldos arrastrados de antes del sistema (ej: ya le
 * presté 100.000 y nunca lo cargué). Después aparece automáticamente en el
 * wizard de la próxima certificación para aplicarle la cuota.
 *
 * Si el préstamo se paga HOY desde una caja, conviene usar Billetera → Nuevo
 * egreso con categoría "Préstamos a empleados": ese flujo crea el egreso y
 * el préstamo en la misma transacción. Un link al pie lo recuerda.
 */
function NuevoPrestamoDialog({
  empleadoId,
  empleadoNombre,
  onClose,
  onSaved,
}: {
  empleadoId: string;
  empleadoNombre: string;
  onClose: () => void;
  onSaved: () => void;
}) {
  const [monto, setMonto] = useState('');
  const [fecha, setFecha] = useState(() => new Date().toISOString().slice(0, 10));
  const [cantidadCuotas, setCantidadCuotas] = useState('');
  const [observaciones, setObservaciones] = useState('');

  const m = useMutation({
    mutationFn: () =>
      prestamosEmpleadosService.create({
        beneficiarioId: empleadoId,
        fecha,
        monto: Number(monto),
        cantidadCuotas: cantidadCuotas ? Number(cantidadCuotas) : undefined,
        observaciones: observaciones.trim() || undefined,
      }),
    onSuccess: () => {
      toast.success('Préstamo registrado — aparece en la próxima certificación');
      onSaved();
      onClose();
    },
    onError: (e) =>
      toast.error(
        (e as { response?: { data?: { message?: string } } }).response?.data?.message ??
          'No se pudo registrar',
      ),
  });

  const cuotaSugerida =
    monto && cantidadCuotas && Number(cantidadCuotas) > 0
      ? Number(monto) / Number(cantidadCuotas)
      : null;

  return (
    <Dialog open onOpenChange={(v) => !v && onClose()}>
      <DialogContent className="max-w-lg">
        <DialogHeader>
          <DialogTitle>Nuevo préstamo / adelanto a {empleadoNombre}</DialogTitle>
          <DialogDescription>
            Registra un saldo pendiente del empleado sin tocar ninguna caja. Útil para cargar
            deudas arrastradas de antes del sistema. En la próxima certificación aparece
            automáticamente para descontar la cuota.
          </DialogDescription>
        </DialogHeader>
        <form
          onSubmit={(e) => {
            e.preventDefault();
            if (!monto || Number(monto) <= 0) return toast.error('El monto es obligatorio');
            m.mutate();
          }}
          className="space-y-4"
        >
          <div className="grid grid-cols-2 gap-3">
            <div className="space-y-2">
              <Label>Monto *</Label>
              <MoneyInput value={monto} onChange={setMonto} required />
            </div>
            <div className="space-y-2">
              <Label>Fecha *</Label>
              <Input
                type="date"
                value={fecha}
                onChange={(e) => setFecha(e.target.value)}
                required
              />
            </div>
          </div>

          <div className="space-y-2">
            <Label>Cantidad de cuotas (opcional)</Label>
            <Input
              type="number"
              min="1"
              step="1"
              value={cantidadCuotas}
              onChange={(e) => setCantidadCuotas(e.target.value)}
              placeholder="Ej: 4 (si querés que lo descuentes en 4 semanas)"
            />
            {cuotaSugerida !== null && (
              <p className="text-xs text-muted">
                Cuota sugerida: {formatearMonto(cuotaSugerida, 'ARS')} por semana.
              </p>
            )}
          </div>

          <div className="space-y-2">
            <Label>Observaciones</Label>
            <Textarea
              value={observaciones}
              onChange={(e) => setObservaciones(e.target.value)}
              placeholder="Ej: saldo arrastrado al 01/12, pedido el viernes para una urgencia…"
              rows={2}
            />
          </div>

          <div className="rounded-md bg-muted/10 p-3 text-xs text-muted">
            <strong className="text-foreground">¿El préstamo sale de una caja hoy?</strong> Mejor
            usá <em>Billetera → Nuevo egreso</em> con categoría &ldquo;Préstamos a empleados&rdquo;
            — ahí descontás la caja y registrás el préstamo en el mismo paso. Este formulario es
            para saldos pendientes que no afectan caja.
          </div>

          <DialogFooter>
            <Button variant="outline" type="button" onClick={onClose}>
              Cancelar
            </Button>
            <Button type="submit" disabled={m.isPending}>
              {m.isPending ? <Loader2 className="h-4 w-4 animate-spin" /> : 'Registrar préstamo'}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
