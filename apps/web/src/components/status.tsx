import type { StatusFatura, StatusParcelamento, StatusRecorrencia, StatusTransacao } from "@financeiro/shared";
import { Badge } from "@/components/ui/badge";

type QualquerStatus = StatusTransacao | StatusFatura | StatusParcelamento | StatusRecorrencia;

const ROTULOS: Record<QualquerStatus, { rotulo: string; variante: "default" | "secondary" | "outline" | "destructive" }> = {
  prevista: { rotulo: "Prevista", variante: "outline" },
  confirmada: { rotulo: "Confirmada", variante: "secondary" },
  cancelada: { rotulo: "Cancelada", variante: "destructive" },
  aberta: { rotulo: "Aberta", variante: "outline" },
  fechada: { rotulo: "Fechada", variante: "secondary" },
  paga: { rotulo: "Paga", variante: "default" },
  ativa: { rotulo: "Ativa", variante: "secondary" },
  quitada: { rotulo: "Quitada", variante: "default" },
};

export function Status({ status }: { status: QualquerStatus }) {
  const { rotulo, variante } = ROTULOS[status];
  return <Badge variant={variante}>{rotulo}</Badge>;
}
