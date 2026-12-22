import { apiClient } from '@/lib/apiClient';

export type EstadoMovimiento = 'CONFIRMADO' | 'ANULADO' | 'REVERSA';
export type TipoMovimiento = 'INGRESO' | 'EGRESO' | 'TRANSFERENCIA' | 'CAMBIO_MONEDA' | 'AJUSTE';
export type MedioPago = 'EFECTIVO' | 'TRANSFERENCIA' | 'CHEQUE_PROPIO' | 'CHEQUE_TERCERO';

export type ImputacionInput = {
  obraId: string;
  monto?: number;
  porcentaje?: number;
};

export type Movimiento = {
  id: string;
  tipo: TipoMovimiento;
  fecha: string;
  cajaId: string;
  moneda: 'ARS' | 'USD';
  monto: string;
  medioPago: MedioPago;
  descripcion?: string | null;
  cotizacion: string;
  cotizacionTipo?: string;
  montoArs: string;
  montoUsd: string;
  beneficiarioId?: string | null;
  empresaId?: string | null;
  categoriaId?: string | null;
  obraIngresoId?: string | null;
  chequeId?: string | null;
  estado: EstadoMovimiento;
  grupoId?: string | null;
  motivoAnulacion?: string | null;
  anuladoAt?: string | null;
  createdAt: string;
  updatedAt?: string;
  // Relaciones (vienen en findOne y listados)
  caja?: { nombre: string; moneda: string; tipo?: string };
  beneficiario?: { nombre: string; tipo?: string } | null;
  empresa?: { id: string; nombre: string } | null;
  categoria?: { nombre: string; codigo?: string } | null;
  imputaciones?: Array<{
    obraId: string;
    monto: string;
    porcentaje: string;
    obra: { nombre: string };
  }>;
  vehiculos?: Array<{
    vehiculoId: string;
    monto: string;
    vehiculo: { id: string; nombre: string; patente: string };
  }>;
  obraIngreso?: { id: string; nombre: string } | null;
  cheque?: {
    id: string;
    tipo: 'PROPIO' | 'TERCERO';
    numero: string;
    banco?: string | null;
    librador?: string | null;
    titular?: string | null;
    fechaPago: string;
    estado: string;
    moneda: 'ARS' | 'USD';
    monto: string;
  } | null;
  createdBy?: { nombre: string } | null;
  anuladoPor?: { nombre: string } | null;
};

export type ListadoMovimientos = {
  total: number;
  page: number;
  pageSize: number;
  data: Movimiento[];
};

export type MovimientoPapelera = Movimiento & {
  deletedAt: string;
  deletedReason?: string | null;
  deletedBy?: { id: string; nombre: string; username: string } | null;
};

export type FiltrosMovimientos = {
  cajaId?: string;
  tipo?: TipoMovimiento;
  beneficiarioId?: string;
  categoriaId?: string;
  obraId?: string;
  estado?: EstadoMovimiento;
  desde?: string;
  hasta?: string;
  q?: string;
  /** Solo estos movimientos (para "Imprimir seleccionados"). */
  ids?: string[];
  page?: number;
  pageSize?: number;
};

export type VehiculoInput = { vehiculoId: string; monto: number };

export type TipoConceptoLiquidacion =
  | 'JORNAL'
  | 'JORNAL_ESPECIAL'
  | 'HORAS_EXTRA'
  | 'VIATICO'
  | 'BONO'
  | 'BOLETO'
  | 'VACACIONES'
  | 'CERTIFICACION'
  | 'SUELDO'
  | 'PRESTAMO_ENTREGADO'
  | 'PRESTAMO_APLICACION'
  | 'DEDUCCION'
  | 'VALE'
  | 'NOTA_SALDO';

export type CrearEgresoInput = {
  fecha: string;
  cajaId: string;
  monto: number;
  medioPago: MedioPago;
  beneficiarioId?: string;
  categoriaId?: string;
  descripcion?: string;
  chequeId?: string;
  cotizacion?: number;
  // Uno de los dos: imputación a obras (comportamiento normal) o a vehículos
  // (cuando la categoría de servicio tiene flag vinculadaVehiculo).
  imputaciones?: ImputacionInput[];
  vehiculos?: VehiculoInput[];
  /** Si viene, el egreso es un adelanto a un empleado por un concepto de
   *  liquidación. Requiere beneficiarioId tipo EMPLEADO. El backend crea el
   *  AdelantoEmpleado pendiente y lo pre-carga en la próxima liquidación. */
  adelantoEmpleado?: { tipoConcepto: TipoConceptoLiquidacion };
};

export type CrearIngresoInput = {
  fecha: string;
  cajaId: string;
  monto: number;
  medioPago: MedioPago;
  beneficiarioId?: string;
  /** Empresa que paga (ej. Fonte, Marcelo, Cardi SAS). Reemplaza al
   *  Beneficiario(EMPRESA_PAGADORA). Reunión Dani 2/12. */
  empresaId?: string;
  categoriaId?: string;
  descripcion?: string;
  obraIngresoId?: string;
  cotizacion?: number;
};

export type TransferirInput = {
  fecha: string;
  cajaOrigenId: string;
  cajaDestinoId: string;
  monto: number;
  descripcion?: string;
};

export type CambioMonedaInput = {
  fecha: string;
  cajaOrigenId: string;
  cajaDestinoId: string;
  montoOrigen: number;
  montoDestino: number;
  cotizacion: number;
  descripcion?: string;
};

export const movimientosService = {
  list: async (filtros: FiltrosMovimientos = {}) => {
    // Limpiar strings vacíos — si el user borra el filtro de fecha, no hay
    // que mandar params desde=""/hasta="" al backend (los parsea mal).
    // Reunión Dani 2/12.
    const params: Record<string, unknown> = {};
    for (const [k, v] of Object.entries(filtros)) {
      if (v !== undefined && v !== null && v !== '') params[k] = v;
    }
    const { data } = await apiClient.get<ListadoMovimientos>('/movimientos', { params });
    return data;
  },
  get: async (id: string) => {
    const { data } = await apiClient.get<Movimiento>(`/movimientos/${id}`);
    return data;
  },
  crearEgreso: async (input: CrearEgresoInput) => {
    const { data } = await apiClient.post<Movimiento>('/movimientos/egresos', input);
    return data;
  },
  crearIngreso: async (input: CrearIngresoInput) => {
    const { data } = await apiClient.post<Movimiento>('/movimientos/ingresos', input);
    return data;
  },
  transferir: async (input: TransferirInput) => {
    const { data } = await apiClient.post('/movimientos/transferencias', input);
    return data as { salida: Movimiento; entrada: Movimiento };
  },
  cambioMoneda: async (input: CambioMonedaInput) => {
    const { data } = await apiClient.post('/movimientos/cambio-moneda', input);
    return data as { salida: Movimiento; entrada: Movimiento };
  },
  anular: async (id: string, motivo: string) => {
    const { data } = await apiClient.post(`/movimientos/${id}/anular`, { motivo });
    return data;
  },
  // B5/B6 (acta 2026-12-10)
  eliminar: async (id: string, motivo?: string) => {
    const { data } = await apiClient.delete(`/movimientos/${id}`, { data: { motivo } });
    return data as { eliminados: number };
  },
  solicitarAnulacion: async (id: string, motivo: string) => {
    const { data } = await apiClient.post(`/movimientos/${id}/solicitar-anulacion`, { motivo });
    return data;
  },
  papelera: async () => {
    const { data } = await apiClient.get<MovimientoPapelera[]>('/movimientos/papelera');
    return data;
  },
  restaurar: async (id: string) => {
    const { data } = await apiClient.post(`/movimientos/papelera/${id}/restaurar`);
    return data;
  },
  editar: async (id: string, patch: EditarMovimientoInput) => {
    const { data } = await apiClient.patch<Movimiento>(`/movimientos/${id}`, patch);
    return data;
  },
  pdfBlob: async (filtros: FiltrosMovimientos) => {
    const params: Record<string, string> = {};
    if (filtros.cajaId) params.cajaId = filtros.cajaId;
    if (filtros.tipo) params.tipo = filtros.tipo;
    if (filtros.obraId) params.obraId = filtros.obraId;
    if (filtros.categoriaId) params.categoriaId = filtros.categoriaId;
    if (filtros.beneficiarioId) params.beneficiarioId = filtros.beneficiarioId;
    if (filtros.estado) params.estado = filtros.estado;
    if (filtros.desde) params.desde = filtros.desde;
    if (filtros.hasta) params.hasta = filtros.hasta;
    if (filtros.q) params.q = filtros.q;
    if (filtros.ids?.length) params.ids = filtros.ids.join(',');
    const { data } = await apiClient.get('/movimientos/pdf', {
      params,
      responseType: 'blob',
    });
    return data as Blob;
  },
};

export type EditarMovimientoInput = {
  fecha?: string;
  descripcion?: string | null;
  beneficiarioId?: string | null;
  categoriaId?: string | null;
  obraIngresoId?: string | null;
  imputaciones?: ImputacionInput[];
};
