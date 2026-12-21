import { expect, test } from "bun:test";
import type { FaturasPluggy } from "@financeiro/shared";
import type { Fatura } from "@/lib/tipos";
import { faturasDaLista } from "./faturas-da-lista";

const interna: Fatura = {
  id: "local", accountId: "bradesco", mesReferencia: "2026-12", dataFechamento: "2026-12-10",
  dataVencimento: "2026-12-17", status: "fechada", totalCentavos: 10000,
};
const bradesco: FaturasPluggy["cartoes"][number] = {
  id: "bradesco", nome: "Cartão Bradesco", consultadoEm: null,
  faturas: [{ id: "banco", vencimento: "2026-12-17", fechamento: "2026-12-10", totalCentavos: 12000 }],
};
const pan: FaturasPluggy["cartoes"][number] = {
  id: "pan", nome: "Cartão Banco PAN", consultadoEm: null,
  faturas: [{ id: "pan-banco", vencimento: "2026-12-13", fechamento: null, totalCentavos: 20000 }],
};

test("mostra faturas vindas só do banco e associa um ciclo local equivalente sem duplicá-lo", () => {
  const conceicao = { ...interna, id: "conceicao", accountId: "conceicao" };
  const linhas = faturasDaLista([conceicao, interna], [bradesco, pan]);
  expect(linhas).toHaveLength(3);
  expect(linhas.find(({ contaId }) => contaId === "bradesco")).toMatchObject({
    interna: { id: "local", totalCentavos: 10000 }, banco: { id: "banco" }, totalCentavos: 12000,
  });
  expect(linhas.find(({ contaId }) => contaId === "pan")).toMatchObject({ fechamento: null, totalCentavos: 20000, banco: { id: "pan-banco" } });
  expect(linhas.find(({ contaId }) => contaId === "conceicao")).toMatchObject({ interna: { id: "conceicao" }, totalCentavos: 10000 });
});

test("mantém datas divergentes e ciclos ambíguos identificáveis por origem", () => {
  expect(faturasDaLista([{ ...interna, dataFechamento: "2026-12-11" }], [bradesco])).toHaveLength(2);
  const [primeira] = bradesco.faturas;
  if (!primeira) throw new Error("fatura de teste ausente");
  expect(faturasDaLista([interna], [{ ...bradesco, faturas: [primeira, { ...primeira, id: "outra" }] }])).toHaveLength(3);
});
