"use client";

import { Confirmar } from "@/components/confirmar";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { api } from "@/lib/api";
import { useAcao } from "@/lib/consultas";
import type { FaturaDetalhe } from "@/lib/tipos";

export function CancelarPagamento({ fatura }: { fatura: FaturaDetalhe }) {
  const cancelar = useAcao(() => api.criar<FaturaDetalhe>(`invoices/${fatura.id}/cancel-payment`));

  return (
    <Card>
      <CardHeader>
        <CardTitle>Pagamentos manuais</CardTitle>
        <CardDescription>O cancelamento remove os registros manuais do cálculo da fatura.</CardDescription>
      </CardHeader>
      <CardContent>
        <Confirmar
          gatilho={<Button variant="outline">Cancelar pagamento</Button>}
          titulo="Cancelar pagamento da fatura?"
          descricao="Os pagamentos manuais desta fatura serão cancelados no sistema. Confira o extrato antes de confirmar."
          rotuloConfirmar="Cancelar pagamento"
          aoConfirmar={() => cancelar.mutateAsync(undefined)}
        />
      </CardContent>
    </Card>
  );
}
