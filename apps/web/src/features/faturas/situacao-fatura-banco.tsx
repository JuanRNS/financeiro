import type { SituacaoFaturaPluggy } from "@financeiro/shared";
import { Badge } from "@/components/ui/badge";

export function SituacaoFaturaBanco({ situacao }: { situacao?: SituacaoFaturaPluggy | undefined }) {
  if (situacao === "paga") return <Badge variant="default">Paga (Pluggy)</Badge>;
  if (situacao === "parcial") return <Badge variant="secondary">Pagamento parcial</Badge>;
  return <Badge variant="outline">Pagamento sem confirmação</Badge>;
}
