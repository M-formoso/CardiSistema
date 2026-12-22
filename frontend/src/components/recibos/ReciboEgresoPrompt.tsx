import { useState } from 'react';
import { FileText, Loader2 } from 'lucide-react';
import { formatearMonto } from '@/lib/formatters';
import { abrirReciboEgreso, useReciboEgresoPrompt } from '@/lib/reciboEgreso';
import { Button } from '@/components/ui/button';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';

/**
 * Modal chico que aparece al guardar un egreso. Vive montado en App para que
 * sobreviva al cierre del formulario que lo disparó.
 */
export function ReciboEgresoPrompt() {
  const { egreso, cerrar } = useReciboEgresoPrompt();
  const [abriendo, setAbriendo] = useState(false);

  return (
    <Dialog open={!!egreso} onOpenChange={(v) => !v && cerrar()}>
      <DialogContent className="max-w-sm">
        <DialogHeader>
          <DialogTitle>Egreso registrado</DialogTitle>
          <DialogDescription>¿Querés descargar el recibo para imprimir o mandar?</DialogDescription>
        </DialogHeader>
        {egreso && (
          <div className="rounded-lg border bg-muted/5 px-3 py-2 text-sm">
            <div className="font-semibold num">{formatearMonto(egreso.monto, egreso.moneda)}</div>
            {egreso.beneficiario && <div className="text-muted">{egreso.beneficiario}</div>}
          </div>
        )}
        <DialogFooter className="gap-2">
          <Button variant="outline" onClick={cerrar}>
            Ahora no
          </Button>
          <Button
            disabled={abriendo}
            onClick={async () => {
              if (!egreso) return;
              setAbriendo(true);
              await abrirReciboEgreso(egreso.id);
              setAbriendo(false);
              cerrar();
            }}
          >
            {abriendo ? (
              <Loader2 className="h-4 w-4 mr-1 animate-spin" />
            ) : (
              <FileText className="h-4 w-4 mr-1" />
            )}
            Descargar recibo
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
