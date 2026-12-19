import { describe, expect, test } from "bun:test";
import { estadoInicial, registrarCompras } from "./notificacoes-dados";

const gasto = (id: string) => ({ id, data: "2026-12-19", descricao: "Loja", valorCentavos: 1000, moeda: "BRL", pendente: true });
const cartao = (gastos: ReturnType<typeof gasto>[]) => ({ id: "cartao", nome: "Cartão", gastos });

describe("avisos de compras", () => {
  test("não avisa sobre histórico e avisa uma vez sobre uma nova compra", () => {
    const inicial = registrarCompras(estadoInicial(), [cartao([gasto("antiga")])]);
    expect(inicial.avisos).toHaveLength(0);
    const atual = registrarCompras(inicial, [cartao([gasto("nova"), gasto("antiga")])]);
    expect(atual.avisos.map((aviso) => aviso.id)).toEqual(["cartao:nova"]);
    expect(registrarCompras(atual, [cartao([gasto("nova"), gasto("antiga")])]).avisos).toHaveLength(1);
  });

  test("preserva referências quando um cartão não foi consultado", () => {
    const inicial = registrarCompras(estadoInicial(), [cartao([gasto("antiga")])]);
    const falha = registrarCompras(inicial, []);
    expect(registrarCompras(falha, [cartao([gasto("nova")])]).avisos).toHaveLength(1);
  });
});
