import "reflect-metadata";
import { afterAll, beforeAll, beforeEach, expect, test } from "bun:test";
import { BadRequestException, ConflictException, NotFoundException } from "@nestjs/common";
import { Test } from "@nestjs/testing";
import type { TestingModule } from "@nestjs/testing";
import { TEMPO_PREPARO_MS, criarUsuario, limparBanco, prepararBanco } from "../../../test/db";
import { criarCategoria, criarCorrente } from "../../../test/fixtures";
import { PrismaModule } from "../../common/prisma.module";
import { PrismaService } from "../../common/prisma.service";
import { Relogio } from "../../common/relogio";
import { paraDataISO } from "../transactions/datas";
import { IncomesModule } from "./incomes.module";
import { IncomesService } from "./incomes.service";

let modulo: TestingModule;
let prisma: PrismaService;
let receitas: IncomesService;
let userId: string;
let corrente: string;
let salario: string;

beforeAll(async () => {
  await prepararBanco();
  modulo = await Test.createTestingModule({ imports: [PrismaModule, IncomesModule] })
    .overrideProvider(Relogio).useValue({ hoje: () => "2026-12-26" }).compile();
  await modulo.init();
  prisma = modulo.get(PrismaService);
  receitas = modulo.get(IncomesService);
}, TEMPO_PREPARO_MS);

afterAll(() => modulo.close());

beforeEach(async () => {
  await limparBanco(prisma);
  userId = await criarUsuario(prisma);
  corrente = await criarCorrente(prisma, userId);
  salario = await criarCategoria(prisma, userId, "receita");
});

async function lancar(tipo: "gasto" | "receita", dataCompra: string, status: "prevista" | "confirmada" = "prevista"): Promise<string> {
  const lancamento = await prisma.transaction.create({
    data: {
      userId,
      accountId: corrente,
      categoryId: salario,
      tipo,
      valorCentavos: 500000,
      descricao: "Salário",
      dataCompra: new Date(dataCompra),
      mesCompetencia: dataCompra.slice(0, 7),
      status,
      origem: "web",
    },
  });
  return lancamento.id;
}

test("lista só receitas previstas, da mais antiga para a mais nova", async () => {
  await lancar("receita", "2026-11-05");
  await lancar("receita", "2026-10-05");
  await lancar("receita", "2026-09-05", "confirmada");
  await lancar("gasto", "2026-10-01");
  const previstas = await receitas.listarPrevistas();
  expect(previstas.map((r) => paraDataISO(r.dataCompra))).toEqual(["2026-10-05", "2026-11-05"]);
});

test("confirmar marca o recebimento; repetir ou confirmar gasto responde 409", async () => {
  const receita = await lancar("receita", "2026-10-05");
  expect((await receitas.confirmar(receita)).status).toBe("confirmada");
  expect(await receitas.confirmar(receita).catch((e: unknown) => e)).toBeInstanceOf(ConflictException);
  const gasto = await lancar("gasto", "2026-10-01");
  expect(await receitas.confirmar(gasto).catch((e: unknown) => e)).toBeInstanceOf(ConflictException);
  expect(await receitas.confirmar("nao-existe").catch((e: unknown) => e)).toBeInstanceOf(NotFoundException);
});

test("liquida parcialmente em várias vezes, preserva a previsão e confirma no total", async () => {
  const id = await lancar("gasto", "2026-10-05");
  const primeira = await receitas.liquidar(id, "2026-10-08", 120000, false);
  expect(primeira).toMatchObject({ status: "prevista", valorCentavos: 500000, dataCompra: new Date("2026-10-05") });
  expect(await prisma.liquidacaoOcorrencia.count({ where: { ocorrenciaId: id } })).toBe(1);
  const final = await receitas.liquidar(id, "2026-10-12", 380000, false);
  expect(final).toMatchObject({ status: "confirmada", valorCentavos: 500000, dataCompra: new Date("2026-10-05"), realizadoEm: new Date("2026-10-12") });
  expect(await receitas.liquidar(id, "2026-10-13", 1, false).catch((e: unknown) => e)).toBeInstanceOf(ConflictException);
});

test("quita restante registra valor divergente e impede excesso sem a opção", async () => {
  const id = await lancar("receita", "2026-10-05");
  await receitas.liquidar(id, "2026-10-08", 100000, false);
  expect(await receitas.liquidar(id, "2026-10-12", 450000, false).catch((e: unknown) => e)).toBeInstanceOf(BadRequestException);
  const final = await receitas.liquidar(id, "2026-10-12", 250000, true);
  expect(final).toMatchObject({ status: "confirmada", valorCentavos: 500000, dataCompra: new Date("2026-10-05") });
  expect((await prisma.liquidacaoOcorrencia.findMany({ where: { ocorrenciaId: id }, orderBy: { data: "asc" } })).at(-1)).toMatchObject({ centavos: 250000, quitaRestante: true });
});

test("vínculo antecipado usa data e valor originais e impede usar o mesmo crédito em outra ocorrência", async () => {
  const id = await lancar("receita", "2026-11-05");
  const outra = await lancar("receita", "2026-12-05");
  const banco = await prisma.transaction.create({
    data: { userId, accountId: corrente, tipo: "receita", valorCentavos: 200000,
      descricao: "Crédito antecipado", status: "confirmada", origem: "pluggy", externalId: "antecipado",
      dataCompra: new Date("2026-10-31"), mesCompetencia: "2026-10" },
  });
  const [tentativa, concorrente] = await Promise.allSettled([
    receitas.liquidar(id, "2026-11-05", 200000, false, banco.id),
    receitas.liquidar(outra, "2026-12-05", 200000, false, banco.id),
  ]);
  expect([tentativa.status, concorrente.status].sort()).toEqual(["fulfilled", "rejected"]);
  expect(await prisma.liquidacaoOcorrencia.findUnique({ where: { movimentoId: banco.id } })).toMatchObject({
    centavos: 200000, data: new Date("2026-10-31"),
  });
  expect(await prisma.transaction.findUnique({ where: { id: banco.id } })).toMatchObject({
    valorCentavos: 200000, dataCompra: new Date("2026-10-31"), mesCompetencia: "2026-10",
  });
});
