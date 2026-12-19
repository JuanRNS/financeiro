import type { ExtratoCartao } from "@financeiro/shared";

export type AvisoCompra = { id: string; cartao: string; descricao: string; data: string; valorCentavos: number; moeda: string; lida: boolean };
export type EstadoAvisos = { conhecidos: Record<string, string[]>; avisos: AvisoCompra[] };
export type LeituraCartao = { id: string; nome: string; gastos: ExtratoCartao["gastos"] };

export const estadoInicial = (): EstadoAvisos => ({ conhecidos: {}, avisos: [] });

/** A primeira leitura de cada cartão estabelece uma referência, sem avisar sobre o histórico. */
export function registrarCompras(estado: EstadoAvisos, cartoes: LeituraCartao[]): EstadoAvisos {
  const conhecidos = { ...estado.conhecidos };
  const novos: AvisoCompra[] = [];
  for (const cartao of cartoes) {
    const anterior = conhecidos[cartao.id];
    const ids = new Set(anterior ?? []);
    for (const gasto of cartao.gastos) {
      if (anterior && !ids.has(gasto.id)) novos.push({
        id: `${cartao.id}:${gasto.id}`, cartao: cartao.nome, descricao: gasto.descricao ?? "Compra no cartão",
        data: gasto.data, valorCentavos: gasto.valorCentavos, moeda: gasto.moeda, lida: false,
      });
      ids.add(gasto.id);
    }
    conhecidos[cartao.id] = [...ids].slice(-5000);
  }
  return { conhecidos, avisos: [...novos, ...estado.avisos].slice(0, 100) };
}
