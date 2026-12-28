import { apiClient } from '@/lib/apiClient';

export type TipoCheque = 'PROPIO' | 'TERCERO';
export type EstadoCheque =
  | 'EN_CARTERA'
  | 'ENTREGADO'
  | 'DEPOSITADO'
  | 'COBRADO'
  | 'EMITIDO'
  | 'DEBITADO'
  | 'RECHAZADO'
  | 'ANULADO';

export type Cheque = {
  id: string;
  tipo: TipoCheque;
  numero: string;
  banco?: string | null;
  sucursal?: string | null;
  librador?: string | null;
  titular?: string | null;
  cuit?: string | null;
  monto: string;
  moneda: 'ARS' | 'USD';
  fechaEmision: string;
  fechaPago: string;
  estado: EstadoCheque;
  beneficiarioId?: string | null;
  empresaId?: string | null;
  empresa?: { id: string; nombre: string } | null;
  observaciones?: string | null;
  beneficiario?: { id: string; nombre: string; tipo: string } | null;
};

export type CreateChequeInput = {
  tipo: TipoCheque;
  numero: string;
  banco?: string;
  sucursal?: string;
  librador?: string;
  titular?: string;
  cuit?: string;
  monto: number;
  moneda?: 'ARS' | 'USD';
  fechaEmision: string;
  fechaPago: string;
  beneficiarioId?: string;
  /** Empresa origen del cheque (quien lo entrega). Reunión Dani 2/12. */
  empresaId?: string;
  observaciones?: string;
  cajaIngresoId?: string;
  obraIngresoId?: string;
};

export type ChequePorVencer = {
  id: string;
  tipo: TipoCheque;
  numero: string;
  banco?: string | null;
  titular?: string | null;
  librador?: string | null;
  fechaPago: string;
  estado: EstadoCheque;
  monto: string;
  moneda: 'ARS' | 'USD';
};

export const chequesService = {
  list: async (params: { tipo?: TipoCheque; estado?: EstadoCheque; q?: string } = {}) => {
    const { data } = await apiClient.get<Cheque[]>('/cheques', { params });
    return data;
  },
  get: async (id: string) => (await apiClient.get<Cheque>(`/cheques/${id}`)).data,
  bancos: async () => (await apiClient.get<string[]>('/cheques/bancos')).data,
  porVencer: async (dias = 7) =>
    (await apiClient.get<ChequePorVencer[]>('/cheques/por-vencer', { params: { dias } })).data,
  create: async (input: CreateChequeInput) =>
    (await apiClient.post<Cheque>('/cheques', input)).data,
  cambiarEstado: async (id: string, estado: EstadoCheque, observacion?: string) =>
    (await apiClient.post<Cheque>(`/cheques/${id}/estado`, { estado, observacion })).data,
};
