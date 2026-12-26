import type { CaixaMes } from "@financeiro/shared";
import { AlertTriangleIcon, CircleCheckIcon, CircleHelpIcon, CircleSlashIcon } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Dinheiro } from "@/components/valor";
import { indicadoresCaixa, LIMITACOES, PERIODOS, SITUACOES } from "./caixa-modelo";

function ValorOuIndisponivel({ centavos }: { centavos: number | null }) {
  return centavos === null ? <span className="font-medium text-muted-foreground">Indisponível</span> : <Dinheiro centavos={centavos} />;
}

function DataAtualizacao({ valor }: { valor: string | null }) {
  if (!valor) return null;
  const data = new Date(valor);
  if (Number.isNaN(data.getTime())) return null;
  return <span className="text-xs text-muted-foreground">Atualizado em {new Intl.DateTimeFormat("pt-BR", { dateStyle: "short", timeStyle: "short" }).format(data)}</span>;
}

function Indicador({ rotulo, valor }: { rotulo: string; valor: number | null }) {
  const insuficiente = rotulo === "Insuficiência" && valor !== null && valor > 0;
  return (
    <div className="grid min-w-0 gap-1">
      <dt className={insuficiente ? "flex items-center gap-1 text-xs font-medium text-destructive" : "text-xs text-muted-foreground"}>
        {insuficiente && <AlertTriangleIcon aria-hidden="true" className="size-3.5" />}{rotulo}
      </dt>
      <dd className={insuficiente ? "font-semibold tabular-nums text-destructive" : "font-medium tabular-nums"}>
        <ValorOuIndisponivel centavos={valor} />
      </dd>
    </div>
  );
}

function IconeSituacao({ situacao }: { situacao: keyof typeof SITUACOES }) {
  if (situacao === "disponivel") return <CircleCheckIcon aria-hidden="true" className="size-4 text-receita" />;
  if (situacao === "desatualizada") return <AlertTriangleIcon aria-hidden="true" className="size-4 text-aviso" />;
  if (situacao === "desconectada") return <CircleSlashIcon aria-hidden="true" className="size-4 text-muted-foreground" />;
  return <CircleHelpIcon aria-hidden="true" className="size-4 text-muted-foreground" />;
}

export function CaixaDoMes({ caixa }: { caixa: CaixaMes }) {
  const indicadores = indicadoresCaixa(caixa);

  return (
    <Card className="min-w-0 xl:col-span-2">
      <CardHeader className="flex flex-wrap items-start justify-between gap-2">
        <div className="grid gap-1">
          <CardTitle>Caixa do mês</CardTitle>
          <CardDescription>Movimentos de caixa, saldos e disponibilidade das contas.</CardDescription>
        </div>
        <Badge variant="outline">{PERIODOS[caixa.periodo]}</Badge>
      </CardHeader>
      <CardContent className="grid min-w-0 gap-5">
        <dl className="grid min-w-0 grid-cols-1 gap-x-4 gap-y-4 sm:grid-cols-2 lg:grid-cols-4">
          {indicadores.filter(([rotulo, valor]) => rotulo !== "Insuficiência" || valor !== null).map(([rotulo, valor]) => <Indicador key={rotulo} rotulo={rotulo} valor={valor} />)}
        </dl>

        {caixa.periodo === "atual" && <div className="flex min-w-0 flex-wrap items-baseline gap-x-2 gap-y-1 rounded-lg border border-border bg-muted/30 px-3 py-2 text-sm">
          <span className="text-muted-foreground">Saldo bancário atual:</span>
          <ValorOuIndisponivel centavos={caixa.saldoBancarioAtualCentavos} />
          <DataAtualizacao valor={caixa.saldoBancarioAtualizadoEm} />
        </div>}

        {caixa.contas.length > 0 && (
          <section aria-labelledby="caixa-contas-titulo" className="grid min-w-0 gap-2">
            <h3 id="caixa-contas-titulo" className="text-sm font-semibold">Disponibilidade por conta</h3>
            <ul className="grid min-w-0 gap-2 sm:grid-cols-2">
              {caixa.contas.map((conta) => {
                const situacao = SITUACOES[conta.situacao];
                return (
                  <li key={conta.id} className="grid min-w-0 gap-2 rounded-lg border border-border p-3">
                    <div className="flex min-w-0 flex-wrap items-center justify-between gap-2">
                      <span className="min-w-0 break-words font-medium">{conta.nome}</span>
                      <Badge variant={situacao.variante}><IconeSituacao situacao={conta.situacao} />{situacao.rotulo}</Badge>
                    </div>
                    <div className="flex min-w-0 flex-wrap items-baseline justify-between gap-x-3 gap-y-1 text-sm">
                      <ValorOuIndisponivel centavos={conta.saldoCentavos} />
                      <DataAtualizacao valor={conta.atualizadoEm} />
                    </div>
                  </li>
                );
              })}
            </ul>
          </section>
        )}

        {caixa.limitacoes.length > 0 && (
          <section aria-label="Limitações do cálculo de caixa" className="grid gap-2 rounded-lg border border-aviso/40 bg-aviso/5 p-3">
            <h3 className="text-sm font-semibold">Limitações do cálculo</h3>
            <ul className="grid gap-1 text-sm text-muted-foreground">
              {caixa.limitacoes.map((limitacao) => <li key={limitacao}>{LIMITACOES[limitacao]}</li>)}
            </ul>
          </section>
        )}
      </CardContent>
    </Card>
  );
}
