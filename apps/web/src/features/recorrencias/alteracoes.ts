import type { Recorrencia } from "@/lib/tipos";

type Editaveis = Pick<Recorrencia, "categoryId" | "descricao" | "valorCentavos" | "diaDoMes" | "intervaloMeses" | "fim">;

/** Só os campos que mudaram: enviar `diaDoMes` ou `fim` faz a API refazer as ocorrências previstas. */
export function camposAlterados(alvo: Editaveis, novos: Editaveis): Partial<Editaveis> {
  return {
    ...(novos.categoryId !== alvo.categoryId && { categoryId: novos.categoryId }),
    ...(novos.descricao !== alvo.descricao && { descricao: novos.descricao }),
    ...(novos.valorCentavos !== alvo.valorCentavos && { valorCentavos: novos.valorCentavos }),
    ...(novos.diaDoMes !== alvo.diaDoMes && { diaDoMes: novos.diaDoMes }),
    ...((novos.intervaloMeses ?? 1) !== (alvo.intervaloMeses ?? 1) && { intervaloMeses: novos.intervaloMeses ?? 1 }),
    ...(novos.fim !== alvo.fim && { fim: novos.fim }),
  };
}
