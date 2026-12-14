import { expect, test } from "bun:test";
import type { InterpretacaoBot } from "@financeiro/shared";
import { aplicarTravas } from "./travas";

const CONTAS = [{ nome: "Conta Corrente" }, { nome: "Nubank" }, { nome: "Dinheiro" }];

const saida = (campos: Partial<InterpretacaoBot>): InterpretacaoBot => ({
  tipo: "gasto",
  valor_total: 120,
  descricao: "x",
  categoria: "Outros",
  conta: "Nubank",
  forma: "a_vista",
  parcelas: null,
  recorrente: false,
  grupo: null,
  data: "2026-10-18",
  confianca: 0.9,
  campos_faltando: [],
  ...campos,
});

const travar = (texto: string, campos: Partial<InterpretacaoBot>, contas = CONTAS): InterpretacaoBot => aplicarTravas(texto, saida(campos), contas);

const celular = "celular 1200 em 10x no Nubank, já paguei 5";
const parcela = "parcela 6 de 10 de 200 no Nubank";

test("valor que o texto não contém vira valor_total faltando", () => {
  expect(travar(celular, { valor_total: 12000 })).toMatchObject({ valor_total: null, campos_faltando: ["valor_total"] });
  expect(travar(celular, { valor_total: 1200 })).toEqual(saida({ valor_total: 1200 }));
  expect(travar("tv 3000 em 10x no Nubank", { valor_total: 3000 }).valor_total).toBe(3000);
});

test("contagens, datas e horas não valem como valor", () => {
  for (const [texto, valor] of [
    ["tv 3000 em 10x no Nubank", 10],
    ["tv 3000 em 10 x no Nubank", 10],
    [celular, 5],
    ["uber 23,50 dia 17/10 no Nubank", 17],
    ["uber 23,50 às 18:30 no Nubank", 18],
    ["uber 23,50 em 17/10/2026 no Nubank", 2026],
    ["parcela 6 de 10 no Nubank, total 2000", 6],
  ] as const) {
    expect(travar(texto, { valor_total: valor })).toMatchObject({ valor_total: null, campos_faltando: ["valor_total"] });
  }
  expect(travar("uber 23,50 às 18:30 no Nubank", { valor_total: 23.5 }).valor_total).toBe(23.5);
});

test("sondas da rodada 4: só o que nunca é valor é barrado; totais óbvios são calculados", () => {
  const casos: [string, number, number | null][] = [
    ["paguei 150 no mercado", 150, 150],
    ["parcela 450 do carro", 450, 450],
    ["tv 3000 em 10 vezes", 10, null],
    ["tv 3000 em 10vezes", 10, null],
    ["mercado 120,50 às 18h", 18, null],
    ["mercado 120,50 às 18h", 120.5, 120.5],
    ["uber 25 às 9h30", 9, null],
    ["uber 25 às 9h30", 25, 25],
    ["parcela 6/10 de 200", 2000, 2000],
    ["parcela 6/10 de 200", 200, null],
    ["3000 em 10x de 300", 300, null],
    ["3000 em 10x de 300", 3000, 3000],
    ["celular em 10x de 120", 1200, 1200],
    ["2x de 50", 100, 100],
    ["2x de 50", 50, null],
    ["uber 23,50 dia 17 no Nubank", 17, 17],
  ];
  for (const [texto, modelo, esperado] of casos) expect([texto, modelo, travar(texto, { valor_total: modelo }).valor_total]).toEqual([texto, modelo, esperado]);
});

test("nome da conta casa só por palavras inteiras", () => {
  const contas = [...CONTAS, { nome: "Inter" }];
  expect(travar("internet 100", { valor_total: 100, conta: "Inter", descricao: "internet" }, contas)).toMatchObject({ conta: null, campos_faltando: ["conta"] });
  expect(travar("internet 100 no inter", { valor_total: 100, conta: "Inter", descricao: "internet" }, contas).conta).toBe("Inter");
  expect(travar("luz 80 na conta corrente", { valor_total: 80, conta: "Conta Corrente" }, contas).conta).toBe("Conta Corrente");
});

test("parcela X de N de V aceita só V × N", () => {
  expect(travar(parcela, { valor_total: 2000 }).valor_total).toBe(2000);
  expect(travar(parcela, { valor_total: 200 }).valor_total).toBeNull();
  expect(travar(parcela, { valor_total: 20000 }).valor_total).toBeNull();
  expect(travar("PARCELA  6 DE 10 DE R$ 1.200,50 no Nubank", { valor_total: 12005 }).valor_total).toBe(12005);
});

test("formatos de valor: vírgula, ponto decimal, milhar e R$", () => {
  expect(travar("netflix 55,90 no Nubank", { valor_total: 55.9 }).valor_total).toBe(55.9);
  expect(travar("spotify 19.99 no Nubank", { valor_total: 19.99 }).valor_total).toBe(19.99);
  expect(travar("geladeira 1.200 no Nubank", { valor_total: 1200 }).valor_total).toBe(1200);
  expect(travar("sofá 1.200,50 no Nubank.", { valor_total: 1200.5 }).valor_total).toBe(1200.5);
  expect(travar("pizza R$ 50 no Nubank", { valor_total: 50 }).valor_total).toBe(50);
});

test("conta não citada vira conta faltando, sem duplicar", () => {
  expect(travar("uber 23,50 ontem", { valor_total: 23.5, conta: "Conta Corrente" })).toMatchObject({ conta: null, campos_faltando: ["conta"] });
  expect(travar("uber 23,50 ontem", { valor_total: 23.5, conta: "Dinheiro", campos_faltando: ["conta"] }).campos_faltando).toEqual(["conta"]);
});

test("conta citada pelo nome ou por uma palavra distintiva, sem acento nem maiúscula, é mantida", () => {
  expect(travar("uber 23,50 no nubank", { valor_total: 23.5 }).conta).toBe("Nubank");
  expect(travar("luz 200 na corrente", { valor_total: 200, conta: "Conta Corrente" }).conta).toBe("Conta Corrente");
  expect(travar("feira 30 em DINHEIRO", { valor_total: 30, conta: "Dinheiro" }).conta).toBe("Dinheiro");
  expect(travar("pão 10 na conta", { valor_total: 10, conta: "Conta Corrente" }).conta).toBeNull();
});

test("palavra da conta que é a descrição ou a categoria não conta como citação", () => {
  const contas = [...CONTAS, { nome: "Mercado Pago" }];
  expect(travar("mercado 120", { conta: "Mercado Pago", descricao: "mercado", categoria: "Mercado" }, contas)).toMatchObject({ conta: null, campos_faltando: ["conta"] });
  expect(travar("mercado 120 no mercado pago", { conta: "Mercado Pago", descricao: "mercado", categoria: "Mercado" }, contas).conta).toBe("Mercado Pago");
});

test("palavra que mais de uma conta ativa tem não identifica a conta", () => {
  const contas = [{ nome: "Itaú Corrente" }, { nome: "Itaú Poupança" }];
  expect(travar("luz 120 no itau", { conta: "Itaú Corrente" }, contas)).toMatchObject({ conta: null, campos_faltando: ["conta"] });
  expect(travar("luz 120 na itau corrente", { conta: "Itaú Corrente" }, contas).conta).toBe("Itaú Corrente");
});

test("no refino, conta e valor iguais ao rascunho anterior são checados contra o texto anterior + o novo", () => {
  const anterior = { interpretacao: saida({ valor_total: 23.5, conta: null, campos_faltando: ["conta"] }), texto: "uber 23,50 ontem" };
  expect(aplicarTravas("no Nubank", saida({ valor_total: 23.5 }), CONTAS, anterior)).toEqual(saida({ valor_total: 23.5 }));
  const corrigido = { interpretacao: saida({ valor_total: 23.5, conta: "Nubank" }), texto: "uber 23,50 no nubank" };
  expect(aplicarTravas("na verdade foi 30", saida({ valor_total: 30 }), CONTAS, corrigido)).toEqual(saida({ valor_total: 30 }));
  expect(aplicarTravas("na verdade foi 30", saida({ valor_total: 300 }), CONTAS, corrigido).valor_total).toBeNull();
  expect(aplicarTravas("foi no dinheiro", saida({ valor_total: 23.5, conta: "Conta Corrente" }), CONTAS, corrigido).conta).toBeNull();
  expect(aplicarTravas("categoria transporte", saida({ valor_total: 23.5, categoria: "Transporte" }), CONTAS, corrigido)).toEqual(
    saida({ valor_total: 23.5, categoria: "Transporte" }),
  );
});

test("no refino, a conta igual à anterior não é herdada se nenhum dos textos a cita", () => {
  const anterior = { interpretacao: saida({ valor_total: 120, conta: "Nubank" }), texto: "mercado 120" };
  expect(aplicarTravas("padaria 15", saida({ valor_total: 15, descricao: "padaria" }), CONTAS, anterior)).toMatchObject({
    conta: null,
    campos_faltando: ["conta"],
  });
});

test("conta cujo nome está contido no de outra conta citada não passa", () => {
  const contas = [...CONTAS, { nome: "Nubank Maria" }];
  expect(travar("mercado 120 no nubank maria", { conta: "Nubank" }, contas)).toMatchObject({ conta: null, campos_faltando: ["conta"] });
  expect(travar("mercado 120 no nubank maria", { conta: "Nubank Maria" }, contas).conta).toBe("Nubank Maria");
  expect(travar("mercado 120 no nubank", { conta: "Nubank" }, contas).conta).toBe("Nubank");
});

test("N parcelas de V e parcela X de N com V cada aceitam só V × N", () => {
  const casos: [string, number, number | null][] = [
    ["tv em 10 parcelas de 300 no nubank", 3000, 3000],
    ["tv em 10 parcelas de 300 no nubank", 300, null],
    ["tv em 10 parcelas de 300 no nubank", 10, null],
    ["parcela 6 de 10, 200 cada", 2000, 2000],
    ["parcela 6 de 10, 200 cada", 200, null],
    ["parcela 6 de 10, 200 cada", 10, null],
    ["parcela 6 de 10 de 200 cada parcela", 2000, 2000],
  ];
  for (const [texto, modelo, esperado] of casos) expect([texto, modelo, travar(texto, { valor_total: modelo }).valor_total]).toEqual([texto, modelo, esperado]);
});

test("já paguei K só é contagem quando o texto tem parcelamento", () => {
  expect(travar("já paguei 500 de luz no nubank", { valor_total: 500 }).valor_total).toBe(500);
  expect(travar(celular, { valor_total: 5 }).valor_total).toBeNull();
});
