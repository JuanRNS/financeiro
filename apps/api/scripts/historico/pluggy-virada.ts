// Histórico: virada única executada em produção em 2026-12-20 (backup financeiro-antes-virada-20261220T173640Z). Fora do build; não rodar de novo.
import { usuarioAtualId } from "../../src/common/current-user";
import { PrismaService } from "../../src/common/prisma.service";
import { Relogio } from "../../src/common/relogio";
import type { Prisma } from "../../src/generated/prisma/client";
import { SincronizacaoCreditoService } from "../../src/modules/loans/sincronizacao-credito.service";
import { identificarInstituicao, itensConfigurados } from "../../src/modules/pluggy/itens-configurados";
import { clientePluggyConfigurado } from "../../src/modules/pluggy/pluggy.client";
import { PreviaSincronizacaoService } from "../../src/modules/pluggy/previa-sincronizacao.service";
import { SincronizacaoMovimentosService } from "../../src/modules/pluggy/sincronizacao-movimentos.service";

async function limparManuais(tx: Prisma.TransactionClient, userId: string, duplicado: string) {
  const cartoes = await tx.account.findMany({
    where: { userId, nome: { contains: "concei", mode: "insensitive" },
      AND: [{ nome: { contains: "bradesco", mode: "insensitive" } }],
      creditCard: { is: { pluggyId: null } } },
    select: { id: true },
  });
  const preservado = cartoes[0];
  if (!preservado || cartoes.length !== 1) throw new Error("cartão manual de Conceição não identificado de forma única");

  const { count: conexoes } = await tx.pluggyConnection.updateMany({
    where: { userId, itemId: duplicado, ativa: true }, data: { ativa: false, instituicao: "Banco PAN" },
  });
  if (conexoes !== 1) throw new Error("o vínculo duplicado do PAN mudou");

  const { count: lancamentos } = await tx.transaction.deleteMany({
    where: {
      userId, origem: { not: "pluggy" }, accountId: { not: preservado.id },
      OR: [{ contaDestinoId: null }, { contaDestinoId: { not: preservado.id } }],
      AND: [{ OR: [{ invoiceId: null }, { invoice: { accountId: { not: preservado.id } } }] }],
    },
  });
  const { count: contratos } = await tx.loan.deleteMany({ where: { userId, pluggyId: null } });
  const { count: parcelamentos } = await tx.installmentPurchase.deleteMany({
    where: { userId, accountId: { not: preservado.id }, transactions: { none: {} } },
  });
  const { count: recorrencias } = await tx.recurrence.deleteMany({
    where: { userId, accountId: { not: preservado.id }, transactions: { none: {} } },
  });
  await tx.recurrence.updateMany({ where: { userId, accountId: { not: preservado.id }, status: "ativa" }, data: { status: "cancelada" } });
  const { count: faturas } = await tx.invoice.deleteMany({
    where: { account: { userId }, accountId: { not: preservado.id }, transactions: { none: {} } },
  });

  const contasManuais = await tx.account.findMany({
    where: {
      userId, id: { not: preservado.id }, pluggyContaId: null,
      OR: [{ creditCard: null }, { creditCard: { pluggyId: null, pluggyBills: { none: {} } } }],
      invoices: { none: {} }, transactions: { none: {} }, transfersIn: { none: {} },
      recurrences: { none: {} }, installmentPurchases: { none: {} },
    },
    select: { id: true },
  });
  const ids = contasManuais.map(({ id }) => id);
  await tx.creditCard.deleteMany({ where: { accountId: { in: ids }, pluggyId: null } });
  const { count: contas } = await tx.account.deleteMany({ where: { userId, id: { in: ids } } });
  return { conexoes, lancamentos, contratos, parcelamentos, recorrencias, faturas, contas };
}

async function executar() {
  const [flag, finalMantido, finalDuplicado] = process.argv.slice(2);
  if (flag !== "--substituir-registros-manuais" || !/^[a-f0-9]{8}$/.test(finalMantido ?? "") ||
      !/^[a-f0-9]{8}$/.test(finalDuplicado ?? "") || finalMantido === finalDuplicado || !process.env.PLUGGY_MOVIMENTOS_DESDE) {
    throw new Error("confirme a virada, a data inicial e os dois finais dos vínculos PAN");
  }
  const prisma = new PrismaService();
  try {
    const userId = await usuarioAtualId(prisma);
    if (await prisma.user.count() !== 1) throw new Error("a virada exige um único proprietário");
    const itens = await itensConfigurados(prisma, userId);
    const [manter, duplicado] = [finalMantido, finalDuplicado].map((final) => [...itens.keys()].filter((id) => id.endsWith(final!)));
    const itemMantido = manter?.[0];
    const itemDuplicado = duplicado?.[0];
    if (!itemMantido || !itemDuplicado || manter.length !== 1 || duplicado.length !== 1) {
      throw new Error("vínculos PAN não identificados de forma única");
    }
    const cliente = clientePluggyConfigurado();
    if (!cliente) throw new Error("credenciais Pluggy ausentes");
    const [contasMantidas, contasDuplicadas, infoMantida, infoDuplicada] = await Promise.all([
      cliente.contas(itemMantido), cliente.contas(itemDuplicado), cliente.item(itemMantido), cliente.item(itemDuplicado),
    ]);
    if (!contasMantidas.length || identificarInstituicao(contasMantidas) !== "Banco PAN" ||
        identificarInstituicao(contasDuplicadas) !== "Banco PAN" ||
        JSON.stringify(contasMantidas.map(({ id }) => id).sort()) !== JSON.stringify(contasDuplicadas.map(({ id }) => id).sort()) ||
        infoMantida.status !== "UPDATED" || infoDuplicada.status !== "UPDATED") {
      throw new Error("equivalência dos vínculos PAN não comprovada");
    }

    const relogio = new Relogio();
    const previa = new PreviaSincronizacaoService(prisma, relogio);
    const sincronizacao = new SincronizacaoMovimentosService(prisma, relogio, previa, new SincronizacaoCreditoService(prisma));
    let removidos: Awaited<ReturnType<typeof limparManuais>> | undefined;
    const resultado = await sincronizacao.executar({
      excluirItemDaColeta: itemDuplicado,
      concluir: async (tx) => { removidos = await limparManuais(tx, userId, itemDuplicado); },
    });
    if (resultado.coletaIncompleta || !removidos) throw new Error("coleta incompleta, a virada não foi aplicada");
    console.log(JSON.stringify({ ...resultado, removidos }));
  } finally {
    await prisma.$disconnect();
  }
}

executar().catch((erro) => {
  if (erro instanceof Error && erro.constructor === Error) console.error(erro.message);
  else console.error("A virada falhou; a transação foi revertida.");
  process.exitCode = 1;
});
