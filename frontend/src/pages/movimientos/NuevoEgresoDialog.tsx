import { useEffect, useMemo, useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { toast } from 'sonner';
import { ofrecerReciboEgreso } from '@/lib/reciboEgreso';
import { Loader2, Plus, Trash2 } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { MoneyInput } from '@/components/ui/money-input';
import { Label } from '@/components/ui/label';
import { Select } from '@/components/ui/select';
import { Combobox, type ComboboxOption } from '@/components/ui/combobox';
import { Textarea } from '@/components/ui/textarea';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import {
  movimientosService,
  type MedioPago,
  type TipoConceptoLiquidacion,
} from '@/services/movimientosService';
import { cajasService } from '@/services/cajasService';
import { obrasService } from '@/services/obrasService';
import { beneficiariosService, type Beneficiario } from '@/services/beneficiariosService';
import { categoriasService, type Categoria } from '@/services/categoriasService';
import { chequesService } from '@/services/chequesService';
import { vehiculosService } from '@/services/vehiculosService';
import { formatearFecha, formatearMonto } from '@/lib/formatters';
import { hoyContable } from '@cardi/shared';

type Linea = { obraId: string; monto: string };
type LineaVehiculo = { vehiculoId: string; monto: string };

/** Tipos de egreso (reunión Dani 18/11): primero se elige el tipo, después
 *  se filtran las categorías y se decide cómo imputar (obras o vehículos).
 *  MANO_OBRA_EMP = pago suelto a un empleado por un concepto de liquidación
 *  (viático, boleto, bono, sueldo…); genera un AdelantoEmpleado que se
 *  pre-carga como "pagado por fuera" en la próxima liquidación semanal. */
type TipoEgreso = 'SERVICIO' | 'PROVEEDOR' | 'GENERAL' | 'MANO_OBRA_EMP';

/** Conceptos admitidos para un adelanto a empleado. Se omiten CERTIFICACION,
 *  PRESTAMO_* (tienen su propio flujo), DEDUCCION/VALE (son descuentos que
 *  solo tienen sentido dentro de la liquidación) y NOTA_SALDO (informativo). */
const CONCEPTOS_ADELANTO: Array<{ value: TipoConceptoLiquidacion; label: string }> = [
  { value: 'JORNAL', label: 'Jornal' },
  { value: 'JORNAL_ESPECIAL', label: 'Jornal especial' },
  { value: 'HORAS_EXTRA', label: 'Horas extra' },
  { value: 'SUELDO', label: 'Sueldo' },
  { value: 'VIATICO', label: 'Viático' },
  { value: 'BOLETO', label: 'Boleto' },
  { value: 'BONO', label: 'Bono' },
  { value: 'VACACIONES', label: 'Vacaciones' },
];

export type ImputacionSugerida = {
  obraId: string;
  nombre?: string;
  saldoPendiente: number;
};

/**
 * Formulario de egreso con imputación a 1..N obras.
 * Si hay una sola línea, el monto se autocompleta con el total.
 * Si hay más, la suma tiene que coincidir con el total (validado al enviar).
 *
 * Usado también desde "Pago a proveedor" en el detalle de un proveedor. En
 * ese flujo se oculta la categoría y se pre-llenan las imputaciones con las
 * obras que tienen saldo pendiente según el último resumen cargado.
 */
export function NuevoEgresoDialog({
  open,
  onOpenChange,
  onCreated,
  beneficiarioInicialId,
  cajaInicialId,
  chequeInicialId,
  imputacionesSugeridas,
}: {
  open: boolean;
  onOpenChange: (v: boolean) => void;
  onCreated: () => void;
  /** Si viene, el beneficiario arranca pre-seleccionado (útil para pagar
   * desde la pantalla de un proveedor). El usuario puede cambiarlo igual. */
  beneficiarioInicialId?: string;
  /** Si viene, la caja arranca pre-seleccionada (útil para "Pagar/Derivar"
   * desde un cheque recién cargado: la caja es la de Cheques donde entró). */
  cajaInicialId?: string;
  /** Si viene, el cheque arranca pre-seleccionado y el tipo del egreso se
   * fuerza a PROVEEDOR (flujo "Derivar" desde el modal de nuevo cheque). */
  chequeInicialId?: string;
  /** Para pago a proveedor: arrancar con las obras que tienen saldo
   * pendiente, con montos en 0 editables. El usuario ingresa cuánto le
   * paga a cada una (puede dejar menos, igual o más que el saldo). */
  imputacionesSugeridas?: ImputacionSugerida[];
}) {
  const qc = useQueryClient();
  const [nuevaCatOpen, setNuevaCatOpen] = useState(false);
  const [fecha, setFecha] = useState(() => hoyContable());
  const [cajaId, setCajaId] = useState(cajaInicialId ?? '');
  const [monto, setMonto] = useState('');
  const [medioPago, setMedioPago] = useState<MedioPago>('EFECTIVO');
  const [beneficiarioId, setBeneficiarioId] = useState(beneficiarioInicialId ?? '');
  const [categoriaId, setCategoriaId] = useState('');
  // Subcategoría elegida (reunión Dani 2/12). Si la categoría elegida tiene
  // hijas, mostramos este selector y es el ID que viaja al backend; si no,
  // viaja el ID de la categoría padre.
  const [subcategoriaId, setSubcategoriaId] = useState('');
  const [nuevaSubcatOpen, setNuevaSubcatOpen] = useState(false);
  const [descripcion, setDescripcion] = useState('');
  const [lineas, setLineas] = useState<Linea[]>(
    imputacionesSugeridas && imputacionesSugeridas.length > 0
      ? imputacionesSugeridas.map((s) => ({ obraId: s.obraId, monto: '' }))
      : [{ obraId: '', monto: '' }],
  );
  const [chequeId, setChequeId] = useState(chequeInicialId ?? '');
  // Reunión Dani 18/11: tipo primero, después se filtran las categorías y la
  // UI del reparto (obras vs vehículos). Si viene imputacionesSugeridas (pago
  // a proveedor desde el detalle del proveedor) o si venimos derivando un
  // cheque recién creado, arrancamos en PROVEEDOR.
  const [tipoEgreso, setTipoEgreso] = useState<TipoEgreso | ''>(
    (imputacionesSugeridas && imputacionesSugeridas.length > 0) || chequeInicialId
      ? 'PROVEEDOR'
      : '',
  );
  const [lineasVeh, setLineasVeh] = useState<LineaVehiculo[]>([]);
  // Si está en true, el reparto entre vehículos se mantiene en partes iguales
  // automáticamente cuando cambia el total o la cantidad de vehículos. Se
  // apaga cuando el usuario edita un monto a mano. El botón "Dividir en
  // partes iguales" lo vuelve a prender (y recalcula). Con 1 solo vehículo
  // el monto se autocompleta con el total en el payload (sin input visible).
  const [autoRepartoVeh, setAutoRepartoVeh] = useState(true);
  // Concepto de liquidación elegido cuando el tipo es MANO_OBRA_EMP. Define
  // bajo qué rubro (viático, boleto, bono, sueldo…) se carga el adelanto y
  // cómo aparece pre-cargado en la próxima liquidación del empleado.
  const [tipoConceptoAdelanto, setTipoConceptoAdelanto] =
    useState<TipoConceptoLiquidacion | ''>('');
  // Reunión Marcelo 2026-12-17: subtipo del flow "Mano de obra".
  //  - EMPLEADO: alguien del staff interno. Permite opcionalmente setear
  //    concepto de adelanto (viático/bono/etc.) que pre-carga en la próxima
  //    liquidación.
  //  - SUBCONTRATISTA: Johnny Maldonado y cia. Egreso simple con beneficiario.
  //  - OTRO: cualquier otra persona de mano de obra.
  const [subtipoManoObra, setSubtipoManoObra] =
    useState<'EMPLEADO' | 'SUBCONTRATISTA' | 'OTRO' | ''>('');
  const [nuevoSubOpen, setNuevoSubOpen] = useState(false);
  const [nuevoProvOpen, setNuevoProvOpen] = useState(false);
  // Reunión Dani 26/11: el egreso General no debe pedir imputación por obra.
  // Si el usuario quiere ver/modificar el reparto que se generará, toca
  // "Ver detalle de imputación".
  const [verDetalleImputacionGeneral, setVerDetalleImputacionGeneral] = useState(false);

  const { data: cajas = [] } = useQuery({
    queryKey: ['cajas', 'activas'],
    queryFn: () => cajasService.list(true),
  });
  const { data: obras = [] } = useQuery({
    queryKey: ['obras', { activo: true }],
    queryFn: () => obrasService.list({ activo: true }),
  });
  const { data: benes = [] } = useQuery({
    queryKey: ['beneficiarios', { activo: true }],
    queryFn: () => beneficiariosService.list({ activo: true }),
  });
  // Las categorías se filtran según el tipo de egreso elegido (reunión 18/11).
  // MANO_OBRA_EMP no usa el combo de categorías (la auto-asigna el backend),
  // así que pasamos undefined para no romper la validación de TipoCategoria.
  const tipoParaCategorias =
    tipoEgreso === 'MANO_OBRA_EMP' || tipoEgreso === '' ? undefined : tipoEgreso;
  const { data: categorias = [] } = useQuery({
    queryKey: ['categorias', { tipo: tipoParaCategorias, soloActivas: true }],
    queryFn: () =>
      categoriasService.list({
        soloActivas: true,
        tipo: tipoParaCategorias,
      }),
  });
  const { data: vehiculos = [] } = useQuery({
    queryKey: ['vehiculos', { activo: true }],
    queryFn: () => vehiculosService.list({ activo: true }),
  });
  const { data: chequesCartera = [] } = useQuery({
    queryKey: ['cheques', 'cartera'],
    queryFn: () => chequesService.list({ estado: 'EN_CARTERA' }),
  });

  const cajaSel = cajas.find((c) => c.id === cajaId);
  const moneda = cajaSel?.moneda ?? 'ARS';
  const modoCheque = cajaSel?.tipo === 'CHEQUES_TERCEROS';
  const chequesDisponibles = useMemo(
    () => chequesCartera.filter((c) => c.moneda === moneda),
    [chequesCartera, moneda],
  );
  const chequeSel = chequesDisponibles.find((c) => c.id === chequeId);
  const categoriaSel = categorias.find((c) => c.id === categoriaId);
  // ID que efectivamente se guarda en el movimiento: si eligió subcategoría,
  // esa; si no, la categoría padre.
  const categoriaIdFinal = subcategoriaId || categoriaId;
  const subcategorias = categoriaSel?.subcategorias ?? [];
  // Si la categoría elegida tiene flag vinculadaVehiculo (ej: Seguro, Rentas
  // Automotor, Mecánica), el egreso se imputa a vehículos en vez de obras.
  const modoVehiculos = categoriaSel?.vinculadaVehiculo === true;
  const totalNum = Number(monto) || 0;
  const sumaLineas = lineas.reduce((acc, l) => acc + (Number(l.monto) || 0), 0);
  const sumaLineasVeh = lineasVeh.reduce((acc, l) => acc + (Number(l.monto) || 0), 0);
  const diferenciaVeh = totalNum - sumaLineasVeh;
  const diferencia = totalNum - sumaLineas;
  const disponibleCheque = chequeSel ? Number(chequeSel.monto) - sumaLineas : 0;

  // Modo "General automático": tipo=General y el usuario no abrió el detalle.
  // El gasto va entero a la obra General (no se reparte entre las obras).
  // Reunión 18/12: Cardi no quiere prorratear los gastos generales.
  const modoGeneralAuto = tipoEgreso === 'GENERAL' && !verDetalleImputacionGeneral;

  const esPrestamoEmpleado = categoriaSel?.codigo === 'PREST_EMP';
  const beneficiarioSel = benes.find((b) => b.id === beneficiarioId);
  const prestamoRequiereEmpleado =
    esPrestamoEmpleado && (!beneficiarioSel || beneficiarioSel.tipo !== 'EMPLEADO');

  // Opciones de beneficiario según tipo elegido (reunión 18/11):
  //  - PROVEEDOR: solo tipo=PROVEEDOR
  //  - SERVICIO/GENERAL: cualquiera (opcional)
  //  - Préstamo a empleado / MANO_OBRA_EMP: solo tipo=EMPLEADO
  const benesFiltrados = useMemo(() => {
    if (esPrestamoEmpleado) return benes.filter((b) => b.tipo === 'EMPLEADO');
    if (tipoEgreso === 'MANO_OBRA_EMP') {
      if (subtipoManoObra === 'EMPLEADO') return benes.filter((b) => b.tipo === 'EMPLEADO');
      if (subtipoManoObra === 'SUBCONTRATISTA') return benes.filter((b) => b.tipo === 'CONTRATISTA');
      if (subtipoManoObra === 'OTRO')
        return benes.filter((b) => b.tipo !== 'EMPRESA_PAGADORA');
      return []; // sin sub-switch elegido, lista vacía
    }
    if (tipoEgreso === 'PROVEEDOR') return benes.filter((b) => b.tipo === 'PROVEEDOR');
    // Excluimos EMPRESA_PAGADORA y EMPLEADOS del general (son "origen" o
    // tienen su propio flujo de liquidación)
    return benes.filter((b) => b.tipo !== 'EMPRESA_PAGADORA' && b.tipo !== 'EMPLEADO');
  }, [benes, esPrestamoEmpleado, tipoEgreso, subtipoManoObra]);

  // En modo "pago a proveedor" (hay imputaciones sugeridas) el total del
  // egreso se calcula automáticamente como la suma de las líneas con monto >0,
  // excepto que haya un cheque (el cheque fija el total). En modo normal, el
  // usuario pone el total y después reparte.
  const esPagoProveedor = !!imputacionesSugeridas && imputacionesSugeridas.length > 0;
  useEffect(() => {
    if (!esPagoProveedor || modoCheque) return;
    const sum = lineas.reduce((acc, l) => acc + (Number(l.monto) || 0), 0);
    setMonto(sum > 0 ? sum.toFixed(2) : '');
  }, [lineas, esPagoProveedor, modoCheque]);

  // Auto-reparto entre vehículos en partes iguales (cuando autoRepartoVeh
  // está activo y hay 2+). Se dispara al cambiar total o cantidad de líneas.
  // No pisa montos si el user editó manualmente (apagó autoRepartoVeh).
  useEffect(() => {
    if (!modoVehiculos) return;
    if (!autoRepartoVeh) return;
    if (lineasVeh.length <= 1) return;
    if (totalNum <= 0) return;
    const parte = Math.round((totalNum / lineasVeh.length) * 100) / 100;
    const montos = lineasVeh.map(() => parte);
    const suma = montos.reduce((a, b) => a + b, 0);
    montos[montos.length - 1] =
      Math.round((montos[montos.length - 1] + (totalNum - suma)) * 100) / 100;
    setLineasVeh((prev) => {
      // Si ya están iguales a los calculados, no re-setear (evita loop infinito).
      const iguales = prev.every((l, i) => Number(l.monto) === montos[i]);
      if (iguales) return prev;
      return prev.map((l, i) => ({ ...l, monto: montos[i].toFixed(0) }));
    });
  }, [totalNum, lineasVeh.length, autoRepartoVeh, modoVehiculos, lineasVeh]);

  const puedeEnviar = useMemo(() => {
    if (!cajaId || totalNum <= 0) return false;
    // Tipo de egreso obligatorio (reunión 18/11), salvo cuando ya viene
    // forzado por el flujo de pago a proveedor.
    if (!tipoEgreso) return false;
    // Según el tipo se requiere categoría o proveedor
    if (tipoEgreso === 'SERVICIO' && !categoriaId) return false;
    if (tipoEgreso === 'GENERAL' && !categoriaId) return false;
    if (tipoEgreso === 'PROVEEDOR' && !beneficiarioId) return false;
    if (tipoEgreso === 'MANO_OBRA_EMP') {
      if (!subtipoManoObra) return false;
      if (!beneficiarioId) return false;
      // Marcelo 2026-12-17: el concepto de adelanto es opcional. Si no se
      // elige, es un egreso simple sin generar AdelantoEmpleado. Si se elige
      // Y subtipo es EMPLEADO, se crea el adelanto como antes.
    }
    if (prestamoRequiereEmpleado) return false;
    if (modoCheque && !chequeId) return false;

    // Modo General automático: alcanza con caja + monto + categoría.
    if (modoGeneralAuto) return true;

    // Modo vehículos:
    //  - 1 vehículo → solo necesita vehiculoId (el monto es el total).
    //  - 2+ vehículos → cada uno con monto > 0, ids únicos, suma = total.
    if (modoVehiculos) {
      if (lineasVeh.length === 1) return !!lineasVeh[0].vehiculoId;
      const conMonto = lineasVeh.filter((l) => l.vehiculoId && Number(l.monto) > 0);
      if (conMonto.length === 0) return false;
      const ids = conMonto.map((l) => l.vehiculoId);
      if (new Set(ids).size !== ids.length) return false; // repetidos
      return Math.abs(diferenciaVeh) < 0.01;
    }

    // En modo proveedor, se aceptan líneas con monto 0 (= obras que no se
    // pagan esta vez). Al menos una línea con monto > 0 y obra, y la suma
    // tiene que cerrar con el total.
    if (esPagoProveedor) {
      const conMonto = lineas.filter((l) => l.obraId && Number(l.monto) > 0);
      if (conMonto.length === 0) return false;
      return Math.abs(diferencia) < 0.01;
    }

    // Reunión Marcelo 2026-12-17: la obra es opcional. Si hay una sola línea
    // y no se eligió obra, el backend la imputa a "General" por defecto.
    if (lineas.length === 1) return true;
    if (lineas.some((l) => !l.obraId || !l.monto)) return false;
    return Math.abs(diferencia) < 0.01;
  }, [
    cajaId,
    totalNum,
    tipoEgreso,
    categoriaId,
    beneficiarioId,
    lineas,
    lineasVeh,
    diferencia,
    diferenciaVeh,
    modoVehiculos,
    modoGeneralAuto,
    prestamoRequiereEmpleado,
    modoCheque,
    chequeId,
    esPagoProveedor,
    tipoConceptoAdelanto,
    subtipoManoObra,
  ]);

  const m = useMutation({
    mutationFn: () => {
      if (modoVehiculos) {
        // Modo vehículos: enviar `vehiculos` sin `imputaciones`.
        // Con 1 solo vehículo el monto es el total (no se pide input).
        const vehiculosPayload =
          lineasVeh.length === 1 && lineasVeh[0].vehiculoId
            ? [{ vehiculoId: lineasVeh[0].vehiculoId, monto: totalNum }]
            : lineasVeh
                .filter((l) => l.vehiculoId && Number(l.monto) > 0)
                .map((l) => ({ vehiculoId: l.vehiculoId, monto: Number(l.monto) }));
        return movimientosService.crearEgreso({
          fecha,
          cajaId,
          monto: totalNum,
          medioPago,
          beneficiarioId: beneficiarioId || undefined,
          categoriaId: categoriaIdFinal || undefined,
          descripcion: descripcion.trim() || undefined,
          chequeId: chequeId || undefined,
          vehiculos: vehiculosPayload,
        });
      }
      // Modo normal: imputación a obras
      let imputaciones: Array<{ obraId: string; monto: number }>;
      if (modoGeneralAuto) {
        // Sin imputación: el backend lo imputa 100% a la obra General.
        imputaciones = [];
      } else if (esPagoProveedor) {
        imputaciones = lineas
          .filter((l) => l.obraId && Number(l.monto) > 0)
          .map((l) => ({ obraId: l.obraId, monto: Number(l.monto) }));
      } else if (lineas.length === 1 && lineas[0].obraId) {
        imputaciones = [{ obraId: lineas[0].obraId, monto: totalNum }];
      } else if (lineas.length === 1) {
        // Marcelo 2026-12-17: sin obra elegida → backend imputa a General.
        imputaciones = [];
      } else {
        imputaciones = lineas.map((l) => ({
          obraId: l.obraId,
          monto: Number(l.monto),
        }));
      }
      return movimientosService.crearEgreso({
        fecha,
        cajaId,
        monto: totalNum,
        medioPago,
        beneficiarioId: beneficiarioId || undefined,
        categoriaId: categoriaIdFinal || undefined,
        descripcion: descripcion.trim() || undefined,
        chequeId: chequeId || undefined,
        imputaciones: imputaciones.length > 0 ? imputaciones : undefined,
        adelantoEmpleado:
          tipoEgreso === 'MANO_OBRA_EMP' &&
          subtipoManoObra === 'EMPLEADO' &&
          tipoConceptoAdelanto
            ? { tipoConcepto: tipoConceptoAdelanto }
            : undefined,
      });
    },
    onSuccess: (mov) => {
      // Sin toast: el modal del recibo ya avisa que se registró.
      const nombreBene = benes.find((b) => b.id === mov.beneficiarioId)?.nombre;
      resetForm();
      onCreated();
      ofrecerReciboEgreso({
        id: mov.id,
        monto: mov.monto,
        moneda: mov.moneda,
        beneficiario: mov.beneficiario?.nombre ?? nombreBene ?? null,
      });
    },
    onError: (err) => {
      toast.error(
        (err as { response?: { data?: { message?: string } } }).response?.data?.message ??
          'No se pudo registrar',
      );
    },
  });

  function resetForm() {
    setMonto('');
    // Si viene de un proveedor, no limpiamos beneficiario ni líneas (esa UX
    // implica que el user quiere cargar varios pagos seguidos al mismo).
    if (!beneficiarioInicialId) setBeneficiarioId('');
    setCategoriaId('');
    setDescripcion('');
    setLineas(
      imputacionesSugeridas && imputacionesSugeridas.length > 0
        ? imputacionesSugeridas.map((s) => ({ obraId: s.obraId, monto: '' }))
        : [{ obraId: '', monto: '' }],
    );
    setChequeId('');
    setTipoConceptoAdelanto('');
    setSubtipoManoObra('');
    setNuevoSubOpen(false);
    setNuevoProvOpen(false);
  }

  // Si cambia la caja, limpiar el cheque elegido. Si la caja nueva es de
  // cheques y el medio no coincide, setearlo. Si deja de ser caja de cheques,
  // volver a EFECTIVO.
  function onCajaChange(nuevoId: string) {
    setCajaId(nuevoId);
    setChequeId('');
    const nuevaCaja = cajas.find((c) => c.id === nuevoId);
    // Autocompletar medio de pago según tipo de caja (Dani pidió no repetir la carga)
    if (nuevaCaja?.tipo === 'CHEQUES_TERCEROS') setMedioPago('CHEQUE_TERCERO');
    else if (nuevaCaja?.tipo === 'EFECTIVO') setMedioPago('EFECTIVO');
    else if (nuevaCaja?.tipo === 'BANCO') setMedioPago('TRANSFERENCIA');
  }

  // Al elegir un cheque: setear monto del egreso = monto del cheque, y auto-
  // completar beneficiario si el cheque ya tenía uno.
  function onChequeChange(id: string) {
    setChequeId(id);
    const ch = chequesDisponibles.find((c) => c.id === id);
    if (ch) {
      setMonto(String(ch.monto));
      if (ch.beneficiarioId && !beneficiarioId) setBeneficiarioId(ch.beneficiarioId);
    }
  }

  function addLinea() {
    setLineas((prev) => [...prev, { obraId: '', monto: '' }]);
  }

  function updateLinea(idx: number, patch: Partial<Linea>) {
    setLineas((prev) => prev.map((l, i) => (i === idx ? { ...l, ...patch } : l)));
  }

  function removeLinea(idx: number) {
    setLineas((prev) => prev.filter((_, i) => i !== idx));
  }

  function autoDistribuir() {
    if (lineas.length === 0 || totalNum <= 0) return;
    const partes = totalNum / lineas.length;
    const redondeadas = lineas.map(() => Math.round(partes * 100) / 100);
    // Ajuste redondeo en la última línea
    const suma = redondeadas.reduce((a, b) => a + b, 0);
    redondeadas[redondeadas.length - 1] += Math.round((totalNum - suma) * 100) / 100;
    setLineas(lineas.map((l, i) => ({ ...l, monto: redondeadas[i].toFixed(2) })));
  }

  // Modo proveedor: lookup rápido obraId → saldoPendiente (del último resumen)
  const saldosPorObraMap = useMemo(() => {
    const map = new Map<string, number>();
    (imputacionesSugeridas ?? []).forEach((s) => map.set(s.obraId, s.saldoPendiente));
    return map;
  }, [imputacionesSugeridas]);

  // Opciones para los combobox buscables (reemplazan a los <Select> nativos)
  const cajasOpts = useMemo<ComboboxOption[]>(
    () => cajas.map((c) => ({ value: c.id, label: c.nombre, hint: `${c.moneda} · ${c.tipo}` })),
    [cajas],
  );
  const chequesOpts = useMemo<ComboboxOption[]>(
    () =>
      chequesDisponibles.map((c) => ({
        value: c.id,
        label: `N° ${c.numero} · ${c.banco ?? 's/banco'} · ${formatearMonto(c.monto, c.moneda)}`,
        hint: `pago ${formatearFecha(c.fechaPago)}${c.librador ? ' · ' + c.librador : c.titular ? ' · ' + c.titular : ''}`,
      })),
    [chequesDisponibles],
  );
  const benesOpts = useMemo<ComboboxOption[]>(
    () => benesFiltrados.map((b) => ({ value: b.id, label: b.nombre, hint: b.tipo })),
    [benesFiltrados],
  );
  const categoriasOpts = useMemo<ComboboxOption[]>(
    () => categorias.map((c) => ({ value: c.id, label: c.nombre, hint: c.codigo })),
    [categorias],
  );
  const obrasOpts = useMemo<ComboboxOption[]>(
    () => obras.map((o) => ({ value: o.id, label: o.nombre })),
    [obras],
  );

  // "Saldar todo": llena cada línea con el saldo pendiente de la obra. Si
  // hay cheque, respeta el total del cheque proporcionalmente (atípico).
  function saldarTodo() {
    if (!esPagoProveedor || !imputacionesSugeridas) return;
    setLineas(
      imputacionesSugeridas.map((s) => ({
        obraId: s.obraId,
        monto: s.saldoPendiente > 0 ? s.saldoPendiente.toFixed(2) : '',
      })),
    );
  }

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-3xl">
        <DialogHeader>
          <DialogTitle>Nuevo egreso</DialogTitle>
          <DialogDescription>
            Elegí tipo (Servicio / Proveedor / General), monto y caja. Según el tipo se abre el
            selector correspondiente abajo.
          </DialogDescription>
        </DialogHeader>
        <form
          onSubmit={(e) => {
            e.preventDefault();
            if (!puedeEnviar) {
              toast.error('Revisá los datos: caja, monto y que las imputaciones cierren exacto');
              return;
            }
            m.mutate();
          }}
          className="space-y-4"
        >
          <div className="grid grid-cols-3 gap-3">
            <div className="space-y-2">
              <Label>Fecha *</Label>
              <Input type="date" value={fecha} onChange={(e) => setFecha(e.target.value)} />
            </div>
            <div className="space-y-2">
              <Label>Caja *</Label>
              <Combobox
                options={cajasOpts}
                value={cajaId}
                onChange={onCajaChange}
                placeholder="Elegí caja…"
                searchPlaceholder="Buscar caja…"
              />
            </div>
            <div className="space-y-2">
              <Label>Medio *</Label>
              <Select
                value={medioPago}
                onChange={(e) => setMedioPago(e.target.value as MedioPago)}
              >
                <option value="EFECTIVO">Efectivo</option>
                <option value="TRANSFERENCIA">Transferencia</option>
                <option value="CHEQUE_PROPIO">Cheque propio</option>
                <option value="CHEQUE_TERCERO">Cheque de tercero</option>
              </Select>
            </div>
          </div>

          {modoCheque && (
            <div className="rounded-md border border-primary/40 bg-primary/5 p-3 space-y-2">
              <Label className="text-xs font-semibold uppercase tracking-wide text-primary">
                Cheque a entregar *
              </Label>
              {chequesDisponibles.length === 0 ? (
                <p className="text-xs text-danger">
                  No hay cheques EN_CARTERA en {moneda}. Cargá uno primero desde "Nuevo cheque".
                </p>
              ) : (
                <>
                  <Combobox
                    options={chequesOpts}
                    value={chequeId}
                    onChange={onChequeChange}
                    placeholder="Elegí cheque…"
                    searchPlaceholder="Buscar por N°, banco o librador…"
                  />
                  {chequeSel && (
                    <div className="text-[11px] text-muted">
                      Librador: {chequeSel.librador ?? chequeSel.titular ?? '—'} · Monto:{' '}
                      <span className="font-semibold text-foreground num">
                        {formatearMonto(chequeSel.monto, chequeSel.moneda)}
                      </span>{' '}
                      · Vencimiento: {formatearFecha(chequeSel.fechaPago)}
                    </div>
                  )}
                </>
              )}
            </div>
          )}

          <div className="grid grid-cols-2 gap-3">
            <div className="space-y-2">
              <Label>Monto total ({moneda}) *</Label>
              <MoneyInput
                value={monto}
                onChange={setMonto}
                required
                readOnly={modoCheque && !!chequeId}
                title={
                  modoCheque && chequeId
                    ? 'El monto es el del cheque elegido — el reparto es por obra'
                    : undefined
                }
              />
            </div>
            <div className="space-y-2">
              <Label>Tipo *</Label>
              {esPagoProveedor ? (
                <div className="h-10 flex items-center px-3 rounded-md border border-border bg-muted/5 text-sm text-muted">
                  Materiales (desde el detalle)
                </div>
              ) : (
                <Combobox
                  options={[
                    { value: 'SERVICIO', label: 'Servicio', hint: 'EPEC, Rentas, Seguros, etc.' },
                    { value: 'PROVEEDOR', label: 'Materiales', hint: 'Casa Santos, Prolectric…' },
                    {
                      value: 'MANO_OBRA_EMP',
                      label: 'Mano de obra',
                      hint: 'Empleado propio o subcontratista',
                    },
                    { value: 'GENERAL', label: 'General', hint: 'Otros gastos, retiros, etc.' },
                  ]}
                  value={tipoEgreso}
                  onChange={(v) => {
                    setTipoEgreso(v as TipoEgreso | '');
                    setCategoriaId('');
                    setBeneficiarioId('');
                    setTipoConceptoAdelanto('');
                    setSubtipoManoObra('');
                    setVerDetalleImputacionGeneral(false);
                  }}
                  placeholder="Elegí tipo…"
                  searchPlaceholder="Buscar tipo…"
                />
              )}
            </div>
          </div>

          {/* Combo dependiente del tipo: categorías (Servicio/General) o
              proveedores. Reemplaza al bloque de "Categoría" standalone. */}
          {tipoEgreso === 'SERVICIO' && (
            <div className="space-y-2">
              <div className="flex items-center justify-between">
                <Label>Servicio (categoría) *</Label>
                <button
                  type="button"
                  onClick={() => setNuevaCatOpen(true)}
                  className="text-xs text-primary hover:underline"
                >
                  + Nueva categoría
                </button>
              </div>
              <Combobox
                options={categoriasOpts}
                value={categoriaId}
                onChange={(v) => {
                  setCategoriaId(v);
                  setSubcategoriaId(''); // reset al cambiar padre
                }}
                placeholder="Elegí servicio…"
                searchPlaceholder="Buscar (EPEC, Rentas, Seguros…)"
                emptyText="Sin categorías de servicio. Creá una con + Nueva categoría."
              />
              <SubcategoriaSelector
                categoriaSel={categoriaSel ?? null}
                subcategorias={subcategorias}
                subcategoriaId={subcategoriaId}
                onSubcategoriaChange={setSubcategoriaId}
                onNueva={() => setNuevaSubcatOpen(true)}
              />
              <p className="text-[11px] text-muted">
                Si la categoría está vinculada a vehículos, el gasto se imputa a uno o varios
                vehículos en vez de obras.
              </p>
            </div>
          )}
          {tipoEgreso === 'PROVEEDOR' && !esPagoProveedor && (
            <div className="space-y-2">
              <div className="flex items-center justify-between">
                <Label>Proveedor *</Label>
                {!nuevoProvOpen && (
                  <button
                    type="button"
                    onClick={() => setNuevoProvOpen(true)}
                    className="text-xs text-primary hover:underline"
                  >
                    + Nuevo proveedor
                  </button>
                )}
              </div>
              {nuevoProvOpen && (
                <NuevoProveedorInline
                  benes={benes}
                  onCancelar={() => setNuevoProvOpen(false)}
                  onCreado={(id) => {
                    setBeneficiarioId(id);
                    setNuevoProvOpen(false);
                  }}
                  onUsarExistente={(id) => {
                    setBeneficiarioId(id);
                    setNuevoProvOpen(false);
                  }}
                />
              )}
              <Combobox
                options={benesOpts}
                value={beneficiarioId}
                onChange={setBeneficiarioId}
                placeholder="Elegí proveedor…"
                searchPlaceholder="Buscar proveedor…"
                emptyText="No hay proveedores. Creá uno con + Nuevo proveedor."
              />
            </div>
          )}
          {tipoEgreso === 'GENERAL' && (
            <div className="space-y-2">
              <div className="flex items-center justify-between">
                <Label>Categoría general *</Label>
                <button
                  type="button"
                  onClick={() => setNuevaCatOpen(true)}
                  className="text-xs text-primary hover:underline"
                >
                  + Nueva categoría
                </button>
              </div>
              <Combobox
                options={categoriasOpts}
                value={categoriaId}
                onChange={(v) => {
                  setCategoriaId(v);
                  setSubcategoriaId(''); // reset al cambiar padre
                }}
                placeholder="Elegí categoría…"
                searchPlaceholder="Buscar categoría…"
                emptyText="Sin categorías generales. Creá una con + Nueva categoría."
              />
              <SubcategoriaSelector
                categoriaSel={categoriaSel ?? null}
                subcategorias={subcategorias}
                subcategoriaId={subcategoriaId}
                onSubcategoriaChange={setSubcategoriaId}
                onNueva={() => setNuevaSubcatOpen(true)}
              />
            </div>
          )}
          {tipoEgreso === 'MANO_OBRA_EMP' && (
            <div className="rounded-md border border-primary/30 bg-primary/5 p-3 space-y-3">
              {/* Sub-switch Empleado / Subcontratista / Otro — Marcelo 2026-12-17.
                  Según la elección, se filtra la lista de beneficiarios. */}
              <div className="space-y-2">
                <Label>¿A quién le pagás? *</Label>
                <div className="flex flex-wrap gap-2">
                  {(
                    [
                      { v: 'EMPLEADO', label: 'Empleado propio' },
                      { v: 'SUBCONTRATISTA', label: 'Subcontratista' },
                      { v: 'OTRO', label: 'Otro' },
                    ] as const
                  ).map((opt) => (
                    <button
                      key={opt.v}
                      type="button"
                      onClick={() => {
                        setSubtipoManoObra(opt.v);
                        setNuevoSubOpen(false);
                        setBeneficiarioId('');
                        setTipoConceptoAdelanto('');
                      }}
                      className={`text-xs px-3 py-1.5 rounded-full border transition-colors ${
                        subtipoManoObra === opt.v
                          ? 'bg-primary text-primary-foreground border-primary'
                          : 'bg-background text-foreground border-border hover:border-primary/60'
                      }`}
                    >
                      {opt.label}
                    </button>
                  ))}
                </div>
              </div>

              {subtipoManoObra && (
                <div className="space-y-2">
                  <div className="flex items-center justify-between">
                    <Label>
                      {subtipoManoObra === 'EMPLEADO'
                        ? 'Empleado *'
                        : subtipoManoObra === 'SUBCONTRATISTA'
                          ? 'Subcontratista *'
                          : 'Persona *'}
                    </Label>
                    {subtipoManoObra === 'SUBCONTRATISTA' && !nuevoSubOpen && (
                      <button
                        type="button"
                        onClick={() => setNuevoSubOpen(true)}
                        className="text-xs text-primary hover:underline"
                      >
                        + Nuevo subcontratista
                      </button>
                    )}
                  </div>
                  {subtipoManoObra === 'SUBCONTRATISTA' && nuevoSubOpen && (
                    <NuevoSubcontratistaInline
                      benes={benes}
                      onCancelar={() => setNuevoSubOpen(false)}
                      onCreado={(id) => {
                        setBeneficiarioId(id);
                        setNuevoSubOpen(false);
                      }}
                      onUsarExistente={(id) => {
                        // Ya existe con otro tipo (ej. cargado en Proveedores):
                        // se elige desde "Otro" para no duplicarlo.
                        setSubtipoManoObra('OTRO');
                        setBeneficiarioId(id);
                        setNuevoSubOpen(false);
                      }}
                    />
                  )}
                  <Combobox
                    options={benesOpts}
                    value={beneficiarioId}
                    onChange={setBeneficiarioId}
                    placeholder={
                      subtipoManoObra === 'EMPLEADO'
                        ? 'Elegí empleado…'
                        : subtipoManoObra === 'SUBCONTRATISTA'
                          ? 'Elegí subcontratista…'
                          : 'Elegí persona…'
                    }
                    searchPlaceholder="Buscar por nombre…"
                    emptyText={
                      subtipoManoObra === 'SUBCONTRATISTA'
                        ? 'No está como subcontratista. Usá + Nuevo subcontratista.'
                        : subtipoManoObra === 'EMPLEADO'
                          ? 'No hay empleados activos.'
                          : 'No hay personas cargadas.'
                    }
                  />
                </div>
              )}

              {/* Concepto opcional: solo tiene sentido con subtipo=EMPLEADO.
                  Si se completa, se crea un AdelantoEmpleado PENDIENTE que
                  aparece pre-cargado en la próxima liquidación semanal. */}
              {subtipoManoObra === 'EMPLEADO' && (
                <div className="space-y-2">
                  <Label>Concepto de liquidación (opcional)</Label>
                  <Combobox
                    options={CONCEPTOS_ADELANTO.map((c) => ({ value: c.value, label: c.label }))}
                    value={tipoConceptoAdelanto}
                    onChange={(v) => setTipoConceptoAdelanto(v as TipoConceptoLiquidacion | '')}
                    allLabel="Sin concepto (egreso simple)"
                    placeholder="Sin concepto (egreso simple)"
                    searchPlaceholder="Buscar concepto…"
                  />
                  <p className="text-[11px] text-muted">
                    Si elegís concepto (viático, bono, etc.) queda registrado como
                    adelanto PENDIENTE y aparece pre-cargado en la próxima liquidación
                    semanal. Si no, es un egreso simple.
                  </p>
                </div>
              )}
            </div>
          )}

          {/* Imputación a VEHÍCULOS: aparece cuando la categoría elegida
              tiene flag vinculadaVehiculo (Seguro, Patentes, Rentas automotor,
              Mecánica). Reemplaza al bloque de obras. */}
          {modoVehiculos && (
            <div className="space-y-2">
              <div className="flex items-center justify-between flex-wrap gap-2">
                <Label>Imputación a vehículo(s) *</Label>
                <div className="flex gap-2 flex-wrap">
                  {lineasVeh.length > 1 && (
                    <Button
                      type="button"
                      variant="outline"
                      size="sm"
                      onClick={() => {
                        setAutoRepartoVeh(true);
                        // Si ya estaba en true, forzar el recálculo manualmente
                        if (autoRepartoVeh && totalNum > 0) {
                          const parte = Math.round((totalNum / lineasVeh.length) * 100) / 100;
                          const montos = lineasVeh.map(() => parte);
                          const suma = montos.reduce((a, b) => a + b, 0);
                          montos[montos.length - 1] =
                            Math.round(
                              (montos[montos.length - 1] + (totalNum - suma)) * 100,
                            ) / 100;
                          setLineasVeh((prev) =>
                            prev.map((l, i) => ({ ...l, monto: montos[i].toFixed(0) })),
                          );
                        }
                      }}
                    >
                      Dividir en partes iguales
                    </Button>
                  )}
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    onClick={() =>
                      setLineasVeh((prev) => [...prev, { vehiculoId: '', monto: '' }])
                    }
                  >
                    <Plus className="h-3 w-3 mr-1" />
                    Agregar vehículo
                  </Button>
                </div>
              </div>
              <div className="space-y-2">
                {lineasVeh.length === 0 && (
                  <p className="text-xs text-muted italic">
                    Agregá al menos un vehículo. Si el gasto es compartido (ej: seguro mensual),
                    repartí el monto entre varios — se divide automáticamente.
                  </p>
                )}
                {lineasVeh.map((l, idx) => (
                  <div key={idx} className="grid grid-cols-[1fr_140px_auto] gap-2 items-center">
                    <Combobox
                      options={vehiculos.map((v) => ({
                        value: v.id,
                        label: v.nombre,
                        hint: v.patente,
                      }))}
                      value={l.vehiculoId}
                      onChange={(v) =>
                        setLineasVeh((prev) =>
                          prev.map((x, i) => (i === idx ? { ...x, vehiculoId: v } : x)),
                        )
                      }
                      placeholder="Elegí vehículo…"
                      searchPlaceholder="Buscar…"
                    />
                    {lineasVeh.length === 1 ? (
                      <div className="text-sm text-muted italic text-right pr-2 num">
                        {totalNum ? formatearMonto(totalNum, moneda) : '—'}
                      </div>
                    ) : (
                      <MoneyInput
                        placeholder="Monto"
                        value={l.monto}
                        onChange={(v) => {
                          setAutoRepartoVeh(false);
                          setLineasVeh((prev) =>
                            prev.map((x, i) => (i === idx ? { ...x, monto: v } : x)),
                          );
                        }}
                      />
                    )}
                    <Button
                      type="button"
                      variant="ghost"
                      size="icon"
                      onClick={() => setLineasVeh((prev) => prev.filter((_, i) => i !== idx))}
                    >
                      <Trash2 className="h-4 w-4" />
                    </Button>
                  </div>
                ))}
              </div>
              {lineasVeh.length > 1 && totalNum > 0 && (
                <div className="text-xs text-right">
                  {Math.abs(diferenciaVeh) < 0.01 ? (
                    <span className="text-success">
                      Suma {formatearMonto(sumaLineasVeh, moneda)} = total exacto
                    </span>
                  ) : (
                    <span className="text-danger">
                      Suma {formatearMonto(sumaLineasVeh, moneda)} · Diferencia{' '}
                      {formatearMonto(diferenciaVeh, moneda)}
                    </span>
                  )}
                </div>
              )}
            </div>
          )}

          {/* Modo General automático: NO pedir imputación — se reparte solo entre
              obras activas al guardar. Cartel compacto + link para ver/editar
              el detalle si hace falta. Reunión Dani 26/11. */}
          {modoGeneralAuto && (
            <div className="rounded-md border border-primary/30 bg-primary/5 p-3 space-y-1.5">
              <div className="flex items-start justify-between gap-2 flex-wrap">
                <div className="text-sm">
                  <div className="font-medium text-foreground">Va a la obra General</div>
                  <div className="text-[11px] text-muted">
                    El gasto se imputa entero a General, sin repartirlo entre las obras.
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => {
                    // Si el gasto es de una obra puntual, se elige a mano.
                    setLineas([{ obraId: '', monto: '' }]);
                    setVerDetalleImputacionGeneral(true);
                  }}
                  className="text-xs text-primary hover:underline shrink-0"
                >
                  Imputar a una obra
                </button>
              </div>
            </div>
          )}

          {/* Imputación a OBRAS — va arriba de categoría porque es más importante
              (define a qué obra se imputa el gasto). En modo "pago a
              proveedor" las obras del último resumen vienen pre-llenas con
              el saldo pendiente visible al lado; el usuario ingresa cuánto
              paga a cada una (puede dejar menos, igual o más que el saldo).

              Se oculta cuando es modo General automático (el usuario puede
              desplegarlo tocando "Ver detalle de imputación" arriba). */}
          {!modoVehiculos && !modoGeneralAuto && (
          <div className="space-y-2">
            <div className="flex items-center justify-between flex-wrap gap-2">
              <Label>Imputación a obra(s)</Label>
              <div className="flex gap-2 flex-wrap">
                {esPagoProveedor && (
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    onClick={saldarTodo}
                    title="Rellena cada línea con el saldo pendiente de la obra"
                  >
                    Saldar todo
                  </Button>
                )}
                {tipoEgreso === 'GENERAL' && (
                  <Button
                    type="button"
                    variant="ghost"
                    size="sm"
                    onClick={() => setVerDetalleImputacionGeneral(false)}
                    title="Imputar entero a la obra General"
                  >
                    Mandar a General
                  </Button>
                )}
                {!esPagoProveedor && lineas.length > 1 && (
                  <Button type="button" variant="outline" size="sm" onClick={autoDistribuir}>
                    Dividir en partes iguales
                  </Button>
                )}
                <Button type="button" variant="outline" size="sm" onClick={addLinea}>
                  <Plus className="h-3 w-3 mr-1" />
                  Agregar obra
                </Button>
              </div>
            </div>
            <div className="space-y-2">
              {lineas.map((l, idx) => {
                const saldoObra = l.obraId ? saldosPorObraMap.get(l.obraId) : undefined;
                const inputEditableSiempre = esPagoProveedor || lineas.length > 1;
                return (
                  <div key={idx} className="space-y-0.5">
                    <div className="grid grid-cols-[1fr_140px_auto] gap-2 items-center">
                      <Combobox
                        options={obrasOpts}
                        value={l.obraId}
                        onChange={(v) => updateLinea(idx, { obraId: v })}
                        placeholder="Elegí obra…"
                        searchPlaceholder="Buscar obra…"
                      />
                      {inputEditableSiempre ? (
                        <MoneyInput
                          placeholder="Monto"
                          value={l.monto}
                          onChange={(v) => updateLinea(idx, { monto: v })}
                        />
                      ) : (
                        <div className="text-sm text-muted italic text-right pr-2 num">
                          {totalNum ? formatearMonto(totalNum, moneda) : '—'}
                        </div>
                      )}
                      {lineas.length > 1 && (
                        <Button
                          type="button"
                          variant="ghost"
                          size="icon"
                          onClick={() => removeLinea(idx)}
                        >
                          <Trash2 className="h-4 w-4" />
                        </Button>
                      )}
                    </div>
                    {saldoObra !== undefined && (
                      <div className="text-[11px] text-muted pl-1">
                        Saldo pendiente:{' '}
                        <span className={saldoObra > 0 ? 'text-danger font-medium' : 'text-success'}>
                          {formatearMonto(saldoObra, moneda)}
                        </span>
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
            {lineas.length > 1 && totalNum > 0 && (
              <div className="text-xs text-right">
                {Math.abs(diferencia) < 0.01 ? (
                  <span className="text-success">
                    Suma: {formatearMonto(sumaLineas, moneda)} = total exacto
                  </span>
                ) : (
                  <span className="text-danger">
                    Suma: {formatearMonto(sumaLineas, moneda)} · Diferencia:{' '}
                    {formatearMonto(diferencia, moneda)}
                  </span>
                )}
              </div>
            )}
            {modoCheque && chequeSel && (
              <div
                className={`text-xs text-right font-medium ${
                  disponibleCheque < 0
                    ? 'text-danger'
                    : disponibleCheque > 0
                      ? 'text-warning'
                      : 'text-success'
                }`}
              >
                Disponible del cheque: {formatearMonto(disponibleCheque, moneda)}
              </div>
            )}
          </div>
          )}

          {/* Warnings de préstamo a empleado — se mantienen por si en el
              futuro habilitamos egreso tipo=Préstamo dentro de "General" */}
          {esPrestamoEmpleado && (
            <p className="text-xs text-warning">
              Se va a crear un préstamo al empleado con saldo = monto. Se descontará en
              liquidaciones futuras.
            </p>
          )}
          {prestamoRequiereEmpleado && (
            <p className="text-xs text-danger">
              Elegí un empleado (categoría "Préstamos a empleados" requiere beneficiario tipo EMPLEADO).
            </p>
          )}

          <div className="space-y-2">
            <Label>Descripción</Label>
            <Textarea
              value={descripcion}
              onChange={(e) => setDescripcion(e.target.value)}
              placeholder="Detalle del gasto…"
              rows={2}
            />
          </div>

          <DialogFooter>
            <Button variant="outline" type="button" onClick={() => onOpenChange(false)}>
              Cancelar
            </Button>
            <Button type="submit" disabled={!puedeEnviar || m.isPending}>
              {m.isPending ? <Loader2 className="h-4 w-4 animate-spin" /> : 'Registrar egreso'}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
      {nuevaCatOpen && (
        <NuevaCategoriaGastoDialog
          tipoInicial={
            tipoEgreso === 'SERVICIO'
              ? 'SERVICIO'
              : tipoEgreso === 'GENERAL'
                ? 'GENERAL'
                : 'GENERAL'
          }
          onClose={() => setNuevaCatOpen(false)}
          onCreada={(cat) => {
            setCategoriaId(cat.id);
            setSubcategoriaId('');
            qc.invalidateQueries({ queryKey: ['categorias'] });
            setNuevaCatOpen(false);
          }}
        />
      )}
      {nuevaSubcatOpen && categoriaSel && (
        <NuevaSubcategoriaDialog
          padre={categoriaSel}
          onClose={() => setNuevaSubcatOpen(false)}
          onCreada={(sub) => {
            setSubcategoriaId(sub.id);
            qc.invalidateQueries({ queryKey: ['categorias'] });
            setNuevaSubcatOpen(false);
          }}
        />
      )}
    </Dialog>
  );
}

/**
 * Selector de subcategoría para mostrar debajo del combo de categoría
 * cuando la elegida tiene subcategorías. Si no tiene ninguna, muestra
 * solo el link "+ Nueva subcategoría". Reunión Dani 2/12.
 */
function SubcategoriaSelector({
  categoriaSel,
  subcategorias,
  subcategoriaId,
  onSubcategoriaChange,
  onNueva,
}: {
  categoriaSel: Categoria | null;
  subcategorias: Categoria[];
  subcategoriaId: string;
  onSubcategoriaChange: (v: string) => void;
  onNueva: () => void;
}) {
  if (!categoriaSel) return null;
  if (subcategorias.length === 0) {
    return (
      <div className="flex items-center justify-end">
        <button
          type="button"
          onClick={onNueva}
          className="text-[11px] text-primary hover:underline"
        >
          + Agregar subcategoría a "{categoriaSel.nombre}"
        </button>
      </div>
    );
  }
  return (
    <div className="space-y-1 pl-3 border-l-2 border-primary/30">
      <div className="flex items-center justify-between">
        <Label className="text-[11px]">Subcategoría (opcional)</Label>
        <button
          type="button"
          onClick={onNueva}
          className="text-[11px] text-primary hover:underline"
        >
          + Nueva
        </button>
      </div>
      <Combobox
        options={subcategorias.map((s) => ({ value: s.id, label: s.nombre, hint: s.codigo }))}
        value={subcategoriaId}
        onChange={onSubcategoriaChange}
        allLabel="Sin subcategoría"
        placeholder="Elegí subcategoría…"
        searchPlaceholder="Buscar…"
        size="sm"
      />
    </div>
  );
}

function NuevaSubcategoriaDialog({
  padre,
  onClose,
  onCreada,
}: {
  padre: Categoria;
  onClose: () => void;
  onCreada: (cat: Categoria) => void;
}) {
  const [nombre, setNombre] = useState('');
  const m = useMutation({
    // D10: el código lo genera el backend desde el nombre.
    mutationFn: () =>
      categoriasService.create({
        nombre: nombre.trim(),
        tipo: padre.tipo,
        vinculadaVehiculo: padre.vinculadaVehiculo,
        parentId: padre.id,
      }),
    onSuccess: (cat) => {
      toast.success('Subcategoría creada');
      onCreada(cat);
    },
    onError: (e) =>
      toast.error(
        (e as { response?: { data?: { message?: string } } }).response?.data?.message ??
          'No se pudo crear',
      ),
  });
  return (
    <Dialog open onOpenChange={(v) => !v && onClose()}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>Nueva subcategoría de "{padre.nombre}"</DialogTitle>
          <DialogDescription>
            Hereda tipo ({padre.tipo}) y flag vehículo del padre. Al crear queda
            seleccionada en el egreso.
          </DialogDescription>
        </DialogHeader>
        <form
          onSubmit={(e) => {
            e.preventDefault();
            if (!nombre.trim()) return toast.error('El nombre es obligatorio');
            m.mutate();
          }}
          className="space-y-3"
        >
          <div className="space-y-1">
            <Label>Nombre *</Label>
            <Input
              value={nombre}
              onChange={(e) => setNombre(e.target.value)}
              placeholder="Ej: Viático pasajes"
              required
            />
          </div>
          <DialogFooter>
            <Button variant="outline" type="button" onClick={onClose}>
              Cancelar
            </Button>
            <Button type="submit" disabled={m.isPending}>
              {m.isPending ? <Loader2 className="h-4 w-4 animate-spin" /> : 'Crear'}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}

function NuevaCategoriaGastoDialog({
  onClose,
  onCreada,
  tipoInicial = 'GENERAL',
}: {
  onClose: () => void;
  onCreada: (cat: Categoria) => void;
  /** Tipo sugerido cuando se crea desde el flujo de egreso con un tipo ya
   * elegido (ej: estoy en modo SERVICIO → arranco en SERVICIO). */
  tipoInicial?: Categoria['tipo'];
}) {
  const [nombre, setNombre] = useState('');
  const [tipo, setTipo] = useState<Categoria['tipo']>(tipoInicial);
  // Reunión Dani 18/11: cuando se crea una categoría de SERVICIO, puede
  // marcarse como "vinculada a vehículos" (Seguro, Patentes, Rentas
  // Automotor, Mecánica). Al elegirla en el egreso, el reparto se hace a
  // vehículos en vez de obras.
  const [vinculadaVehiculo, setVinculadaVehiculo] = useState(false);

  const m = useMutation({
    // D10: el código lo genera el backend desde el nombre.
    mutationFn: () =>
      categoriasService.create({
        nombre: nombre.trim(),
        tipo,
        vinculadaVehiculo: tipo === 'SERVICIO' ? vinculadaVehiculo : false,
      }),
    onSuccess: (cat) => {
      toast.success('Categoría creada');
      onCreada(cat);
    },
    onError: (e) =>
      toast.error(
        (e as { response?: { data?: { message?: string } } }).response?.data?.message ??
          'No se pudo crear',
      ),
  });

  return (
    <Dialog open onOpenChange={(v) => !v && onClose()}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>Nueva categoría de gasto</DialogTitle>
          <DialogDescription>
            Al crear, queda seleccionada en el egreso automáticamente.
          </DialogDescription>
        </DialogHeader>
        <form
          onSubmit={(e) => {
            e.preventDefault();
            if (!nombre.trim()) return toast.error('El nombre es obligatorio');
            m.mutate();
          }}
          className="space-y-4"
        >
          <div className="space-y-2">
            <Label>Nombre *</Label>
            <Input
              value={nombre}
              onChange={(e) => setNombre(e.target.value)}
              placeholder="Fletes, Combustible…"
              required
            />
          </div>
          <div className="space-y-2">
            <Label>Tipo *</Label>
            <Combobox
              options={[
                { value: 'SERVICIO', label: 'Servicio', hint: 'EPEC, Rentas, Seguros…' },
                { value: 'PROVEEDOR', label: 'Materiales', hint: 'Casa Santos, Prolectric…' },
                { value: 'GENERAL', label: 'General', hint: 'Gastos generales' },
                { value: 'MANO_DE_OBRA', label: 'Mano de obra', hint: 'Contratistas, oficios externos' },
                { value: 'INGRESO', label: 'Ingreso', hint: 'Solo para ingresos' },
              ]}
              value={tipo}
              onChange={(v) => setTipo(v as Categoria['tipo'])}
              placeholder="Elegí tipo…"
              searchPlaceholder="Buscar tipo…"
            />
          </div>
          {tipo === 'SERVICIO' && (
            <label className="flex items-start gap-2 rounded-md border border-border bg-muted/5 p-3 cursor-pointer">
              <input
                type="checkbox"
                checked={vinculadaVehiculo}
                onChange={(e) => setVinculadaVehiculo(e.target.checked)}
                className="mt-0.5 h-4 w-4 accent-primary"
              />
              <div className="flex-1">
                <div className="text-sm font-medium">Vinculada a vehículos</div>
                <div className="text-[11px] text-muted">
                  Al elegir esta categoría en un egreso, el reparto será entre vehículos
                  (seguro, patente, mecánica, etc.) en lugar de obras.
                </div>
              </div>
            </label>
          )}
          <DialogFooter>
            <Button variant="outline" type="button" onClick={onClose}>
              Cancelar
            </Button>
            <Button type="submit" disabled={m.isPending}>
              {m.isPending ? <Loader2 className="h-4 w-4 animate-spin" /> : 'Crear'}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}

const TIPO_BENEFICIARIO_LABEL: Record<string, string> = {
  PROVEEDOR: 'proveedor',
  PROFESIONAL: 'profesional',
  EMPLEADO: 'empleado',
  OTRO: 'otro',
};

/**
 * Alta rápida de un subcontratista desde el egreso de mano de obra. Antes de
 * crear, avisa si ya hay alguien con un nombre parecido cargado con otro tipo
 * (ej. en Proveedores) para no duplicarlo.
 */
function NuevoSubcontratistaInline({
  benes,
  onCreado,
  onUsarExistente,
  onCancelar,
}: {
  benes: Beneficiario[];
  onCreado: (id: string) => void;
  onUsarExistente: (id: string) => void;
  onCancelar: () => void;
}) {
  const qc = useQueryClient();
  const [nombre, setNombre] = useState('');
  const [cuit, setCuit] = useState('');
  const norm = (x: string) =>
    x.normalize('NFD').replace(/[\u0300-\u036f]/g, '').trim().toLowerCase();
  const buscado = norm(nombre);
  const parecidos =
    buscado.length >= 3
      ? benes
          .filter((b) => b.tipo !== 'EMPRESA_PAGADORA' && norm(b.nombre).includes(buscado))
          .slice(0, 3)
      : [];
  const yaEsSub = parecidos.find((b) => b.tipo === 'CONTRATISTA' && norm(b.nombre) === buscado);

  const crear = useMutation({
    mutationFn: () =>
      beneficiariosService.create({
        tipo: 'CONTRATISTA',
        nombre: nombre.trim(),
        cuitCuil: cuit.trim() || undefined,
      }),
    onSuccess: (b) => {
      qc.invalidateQueries({ queryKey: ['beneficiarios'] });
      toast.success(`Subcontratista "${b.nombre}" creado`);
      onCreado(b.id);
    },
    onError: (e: unknown) => {
      const msg =
        (e as { response?: { data?: { message?: string } } })?.response?.data?.message ??
        'No se pudo crear el subcontratista';
      toast.error(msg);
    },
  });

  return (
    <div className="rounded-md border border-border bg-background p-3 space-y-2">
      <div className="grid grid-cols-1 sm:grid-cols-[1fr_160px] gap-2">
        <Input
          autoFocus
          value={nombre}
          onChange={(e) => setNombre(e.target.value)}
          placeholder="Nombre del subcontratista"
          aria-label="Nombre del subcontratista"
        />
        <Input
          value={cuit}
          onChange={(e) => setCuit(e.target.value)}
          placeholder="CUIT (opcional)"
          aria-label="CUIT del subcontratista"
        />
      </div>
      {parecidos.length > 0 && (
        <div className="space-y-1 text-xs">
          <p className="text-muted">Ya hay cargados con ese nombre:</p>
          {parecidos.map((b) => (
            <div key={b.id} className="flex items-center justify-between gap-2">
              <span>
                {b.nombre}{' '}
                <span className="text-muted">
                  ({b.tipo === 'CONTRATISTA' ? 'subcontratista' : (TIPO_BENEFICIARIO_LABEL[b.tipo] ?? b.tipo)})
                </span>
              </span>
              <button
                type="button"
                className="text-primary hover:underline shrink-0"
                onClick={() => (b.tipo === 'CONTRATISTA' ? onCreado(b.id) : onUsarExistente(b.id))}
              >
                Usar este
              </button>
            </div>
          ))}
        </div>
      )}
      <div className="flex justify-end gap-2">
        <Button type="button" variant="ghost" size="sm" onClick={onCancelar}>
          Cancelar
        </Button>
        <Button
          type="button"
          size="sm"
          disabled={nombre.trim().length < 2 || !!yaEsSub || crear.isPending}
          onClick={() => crear.mutate()}
        >
          {crear.isPending && <Loader2 className="h-3.5 w-3.5 animate-spin mr-1" />}
          Crear subcontratista
        </Button>
      </div>
    </div>
  );
}

function NuevoProveedorInline({
  benes,
  onCreado,
  onUsarExistente,
  onCancelar,
}: {
  benes: Beneficiario[];
  onCreado: (id: string) => void;
  onUsarExistente: (id: string) => void;
  onCancelar: () => void;
}) {
  const qc = useQueryClient();
  const [nombre, setNombre] = useState('');
  const [cuit, setCuit] = useState('');
  const norm = (x: string) =>
    x.normalize('NFD').replace(/[\u0300-\u036f]/g, '').trim().toLowerCase();
  const buscado = norm(nombre);
  const parecidos =
    buscado.length >= 3
      ? benes
          .filter((b) => b.tipo !== 'EMPRESA_PAGADORA' && norm(b.nombre).includes(buscado))
          .slice(0, 3)
      : [];
  const yaEsProv = parecidos.find((b) => b.tipo === 'PROVEEDOR' && norm(b.nombre) === buscado);

  const crear = useMutation({
    mutationFn: () =>
      beneficiariosService.create({
        tipo: 'PROVEEDOR',
        nombre: nombre.trim(),
        cuitCuil: cuit.trim() || undefined,
      }),
    onSuccess: (b) => {
      qc.invalidateQueries({ queryKey: ['beneficiarios'] });
      toast.success(`Proveedor "${b.nombre}" creado`);
      onCreado(b.id);
    },
    onError: (e: unknown) => {
      const msg =
        (e as { response?: { data?: { message?: string } } })?.response?.data?.message ??
        'No se pudo crear el proveedor';
      toast.error(msg);
    },
  });

  return (
    <div className="rounded-md border border-border bg-background p-3 space-y-2">
      <div className="grid grid-cols-1 sm:grid-cols-[1fr_160px] gap-2">
        <Input
          autoFocus
          value={nombre}
          onChange={(e) => setNombre(e.target.value)}
          placeholder="Nombre del proveedor"
          aria-label="Nombre del proveedor"
        />
        <Input
          value={cuit}
          onChange={(e) => setCuit(e.target.value)}
          placeholder="CUIT (opcional)"
          aria-label="CUIT del proveedor"
        />
      </div>
      {parecidos.length > 0 && (
        <div className="space-y-1 text-xs">
          <p className="text-muted">Ya hay cargados con ese nombre:</p>
          {parecidos.map((b) => (
            <div key={b.id} className="flex items-center justify-between gap-2">
              <span>
                {b.nombre}{' '}
                <span className="text-muted">
                  ({TIPO_BENEFICIARIO_LABEL[b.tipo] ?? b.tipo})
                </span>
              </span>
              <button
                type="button"
                className="text-primary hover:underline shrink-0"
                onClick={() => (b.tipo === 'PROVEEDOR' ? onCreado(b.id) : onUsarExistente(b.id))}
              >
                Usar este
              </button>
            </div>
          ))}
        </div>
      )}
      <div className="flex justify-end gap-2">
        <Button type="button" variant="ghost" size="sm" onClick={onCancelar}>
          Cancelar
        </Button>
        <Button
          type="button"
          size="sm"
          disabled={nombre.trim().length < 2 || !!yaEsProv || crear.isPending}
          onClick={() => crear.mutate()}
        >
          {crear.isPending && <Loader2 className="h-3.5 w-3.5 animate-spin mr-1" />}
          Crear proveedor
        </Button>
      </div>
    </div>
  );
}
