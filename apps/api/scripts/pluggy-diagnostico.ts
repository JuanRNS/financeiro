// Leitura somente de diagnóstico: não grava nada. No container: `node dist/pluggy-diagnostico.js`.
import type { DataISO } from "@financeiro/shared";
import { PluggyClient } from "../src/modules/pluggy/pluggy.client";
import type { PluggyConta, PluggyTransacao } from "../src/modules/pluggy/pluggy.tipos";

const INICIO: DataISO = "2026-10-01";
const MAX_EXEMPLOS = 5;

function exigir(nome: string): string {
  const valor = process.env[nome]?.trim();
  if (!valor) {
    console.error(`Variável ${nome} ausente ou vazia. Preencha o .env e suba o container de novo.`);
    process.exit(1);
  }
  return valor;
}

function ehParcelada(t: PluggyTransacao): boolean {
  return (t.creditCardMetadata?.totalInstallments ?? 0) > 1;
}

function contagem(valores: (string | null | undefined)[]): string {
  const mapa = new Map<string, number>();
  for (const v of valores) mapa.set(v ?? "(vazio)", (mapa.get(v ?? "(vazio)") ?? 0) + 1);
  return [...mapa].map(([k, n]) => `${k}=${n}`).join(", ") || "-";
}

function imprimirConta(conta: PluggyConta, transacoes: PluggyTransacao[]): void {
  const digitos = conta.number ? conta.number.slice(-4) : "-";
  const parceladas = transacoes.filter(ehParcelada);
  console.log(`  Conta "${conta.name}" final ${digitos} (${conta.type}/${conta.subtype ?? "-"})`);
  console.log(`    POSTED=${transacoes.filter((t) => t.status === "POSTED").length} PENDING=${transacoes.filter((t) => t.status === "PENDING").length}`);
  console.log(`    com billId=${transacoes.filter((t) => t.creditCardMetadata?.billId).length} com category=${transacoes.filter((t) => t.category).length} com parcelas=${parceladas.length} com purchaseDate=${transacoes.filter((t) => t.creditCardMetadata?.purchaseDate).length}`);
  console.log(`    operationType: ${contagem(transacoes.map((t) => t.operationType))}`);
  if (conta.type !== "CREDIT") return;
  for (const t of parceladas.slice(0, MAX_EXEMPLOS)) {
    const m = t.creditCardMetadata;
    console.log(`    parcelada: date=${t.date.slice(0, 10)} purchaseDate=${m?.purchaseDate?.slice(0, 10) ?? "(vazio)"} parcela=${m?.installmentNumber ?? "?"}/${m?.totalInstallments ?? "?"} valor=${t.amount}`);
  }
}

async function main(): Promise<void> {
  const cliente = new PluggyClient({ clientId: exigir("PLUGGY_CLIENT_ID"), clientSecret: exigir("PLUGGY_CLIENT_SECRET") });
  const itemIds = exigir("PLUGGY_ITEM_IDS")
    .split(",")
    .map((id) => id.trim())
    .filter((id) => id !== "");

  let falhas = 0;
  for (const [i, itemId] of itemIds.entries()) {
    try {
      const item = await cliente.item(itemId);
      console.log(`Item ${i + 1}: status=${item.status} consentExpiresAt=${item.consentExpiresAt ?? "(vazio)"}`);
      for (const conta of await cliente.contas(itemId)) {
        imprimirConta(conta, await cliente.transacoes(conta.id, INICIO));
      }
    } catch (erro: unknown) {
      falhas++;
      console.error(`Item ${i + 1}: ${erro instanceof Error ? `${erro.name}: ${erro.message}` : "erro desconhecido"}`);
    }
  }
  if (falhas > 0) process.exit(1);
}

main().catch((erro: unknown) => {
  console.error(erro instanceof Error ? `${erro.name}: ${erro.message}` : "erro desconhecido");
  process.exit(1);
});
