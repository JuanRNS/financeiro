import type { FontePagamentoFaturaPluggy, SituacaoFaturaPluggy } from "@financeiro/shared";
import { Badge } from "@/components/ui/badge";

export function SituacaoFaturaBanco({ situacao, fonte }: {
  situacao?: SituacaoFaturaPluggy | undefined;
  fonte?: FontePagamentoFaturaPluggy | undefined;
}) {
  if (situacao === "paga" && fonte === "conciliacao_pluggy") {
    return <Badge variant="default">Paga por conciliação Pluggy</Badge>;
  }
  if (situacao === "paga") return <Badge variant="default">Paga (Pluggy)</Badge>;
  if (situacao === "parcial") return <Badge variant="secondary">Pagamento parcial</Badge>;
  return <Badge variant="outline">Pagamento sem confirmação</Badge>;
}
