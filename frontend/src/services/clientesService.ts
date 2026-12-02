import { apiClient } from '@/lib/apiClient';

export type Cliente = {
  id: string;
  nombre: string;
  cuitCuil?: string | null;
  contacto?: string | null;
  observaciones?: string | null;
  activo: boolean;
  _count?: { obras: number };
  obras?: Array<{ id: string; nombre: string; tipo: string; estado: string }>;
  createdAt: string;
  updatedAt: string;
};

export type CreateClienteInput = {
  nombre: string;
  cuitCuil?: string;
  contacto?: string;
  observaciones?: string;
};

export const clientesService = {
  list: async (params?: { activo?: boolean; q?: string }) => {
    const { data } = await apiClient.get<Cliente[]>('/clientes', { params });
    return data;
  },
  get: async (id: string) => (await apiClient.get<Cliente>(`/clientes/${id}`)).data,
  create: async (input: CreateClienteInput) =>
    (await apiClient.post<Cliente>('/clientes', input)).data,
  update: async (id: string, input: Partial<CreateClienteInput>) =>
    (await apiClient.patch<Cliente>(`/clientes/${id}`, input)).data,
  desactivar: async (id: string) =>
    (await apiClient.delete<Cliente>(`/clientes/${id}`)).data,
  activar: async (id: string) =>
    (await apiClient.post<Cliente>(`/clientes/${id}/activar`)).data,
};
