import { create } from 'zustand';
import { toast } from 'sonner';
import { apiClient } from '@/lib/apiClient';

/**
 * Recibo de un egreso (pedido de Cardi 22/12): formato recibo con firma, sin
 * equivalentes en dólares. El backend crea el recibo la primera vez y después
 * lo reusa.
 *
 * Abre la ventana antes de pedir el PDF: si se abre después del await, Safari
 * y algunos celulares la bloquean como popup.
 */
export async function abrirReciboEgreso(movimientoId: string): Promise<void> {
  const ventana = window.open('', '_blank');
  try {
    const res = await apiClient.get(`/recibos/movimiento/${movimientoId}/pdf`, {
      responseType: 'blob',
    });
    const blob = new Blob([res.data as BlobPart], { type: 'application/pdf' });
    const url = URL.createObjectURL(blob);
    if (ventana) ventana.location.href = url;
    else window.open(url, '_blank');
    setTimeout(() => URL.revokeObjectURL(url), 60_000);
  } catch (e) {
    ventana?.close();
    let mensaje = 'No se pudo generar el recibo';
    // Con responseType blob el error también llega como blob.
    const data = (e as { response?: { data?: unknown } }).response?.data;
    if (data instanceof Blob) {
      try {
        const json = JSON.parse(await data.text()) as { message?: string };
        if (json.message) mensaje = json.message;
      } catch {
        /* queda el mensaje genérico */
      }
    }
    toast.error(mensaje);
  }
}

type EgresoRecien = {
  id: string;
  monto: string;
  moneda: 'ARS' | 'USD';
  beneficiario?: string | null;
};

export const useReciboEgresoPrompt = create<{
  egreso: EgresoRecien | null;
  pedir: (e: EgresoRecien) => void;
  cerrar: () => void;
}>((set) => ({
  egreso: null,
  pedir: (egreso) => set({ egreso }),
  cerrar: () => set({ egreso: null }),
}));

/** Ofrece el recibo de un egreso recién guardado. */
export const ofrecerReciboEgreso = (e: EgresoRecien) => useReciboEgresoPrompt.getState().pedir(e);
