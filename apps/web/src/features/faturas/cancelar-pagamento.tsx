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
        <CardTitle>Fatura paga</CardTitle>
        <CardDescription>Cancelar o pagamento desfaz a transferência e devolve a fatura para fechada (ou aberta, se ainda não fechou).</CardDescription>
      </CardHeader>
      <CardContent>
        <Confirmar
          gatilho={<Button variant="outline">Cancelar pagamento</Button>}
          titulo="Cancelar pagamento da fatura?"
          descricao="A transferência do pagamento é cancelada e o valor volta para a conta de origem. A fatura passa a contar como a pagar de novo."
          rotuloConfirmar="Cancelar pagamento"
          aoConfirmar={() => cancelar.mutateAsync(undefined)}
        />
      </CardContent>
    </Card>
  );
}
