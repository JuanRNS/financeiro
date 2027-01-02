import { centavosPluggy } from "./centavos-pluggy";
import { Injectable, ServiceUnavailableException } from "@nestjs/common";
import { z } from "zod";
import type { DataISO } from "@financeiro/shared";
import type { Prisma } from "../../generated/prisma/client";
import { usuarioAtualId } from "../../common/current-user";
import { PrismaService } from "../../common/prisma.service";
import { itensConfigurados } from "./itens-configurados";
import { clientePluggyConfigurado, PluggyErro } from "./pluggy.client";
import type { PluggyConta } from "./pluggy.tipos";

const dataHora = z.iso.datetime({ offset: true });

export function saldoInformado(conta: PluggyConta) {
  if (conta.type !== "BANK" || conta.currencyCode !== "BRL" || conta.balance == null) return null;
  const saldoPluggyCentavos = centavosPluggy(conta.balance);
  if (!Number.isInteger(saldoPluggyCentavos) || saldoPluggyCentavos < -2_147_483_648 || saldoPluggyCentavos > 2_147_483_647) return null;
  const data = dataHora.safeParse(conta.updatedAt).data;
  return { saldoPluggyCentavos, saldoPluggyAtualizadoEm: data ? new Date(data) : null };
}

export async function guardarSaldos(prisma: Pick<PrismaService, "account"> | Pick<Prisma.TransactionClient, "account">, userId: string, contas: Iterable<PluggyConta>): Promise<number> {
  // A mesma conta pode aparecer em mais de um vínculo. Cada amostra é comparada com a data já gravada.
  let atualizados = 0;
  for (const conta of contas) {
    const saldo = saldoInformado(conta);
    if (!saldo) continue;
    const data = saldo.saldoPluggyAtualizadoEm;
    const resultado = await prisma.account.updateMany({
      where: {
        userId, pluggyContaId: conta.id, ativo: true,
        OR: [{ saldoPluggyAtualizadoEm: null }, ...(data ? [{ saldoPluggyAtualizadoEm: { lte: data } }] : [])],
      },
      data: saldo,
    });
    atualizados += resultado.count;
  }
  return atualizados;
}

/** Grava apenas amostras com carimbo de origem; repetição da mesma coleta é idempotente. */
export async function guardarSnapshots(
  tx: Prisma.TransactionClient, userId: string,
  contas: Iterable<{ conta: PluggyConta; itemId: string }>, extratoDesde?: DataISO,
): Promise<void> {
  for (const { conta, itemId } of contas) {
    const saldo = saldoInformado(conta);
    if (!saldo?.saldoPluggyAtualizadoEm) continue;
    const account = await tx.account.findFirst({
      where: { userId, pluggyContaId: conta.id, tipo: "corrente" }, select: { id: true },
    });
    if (!account) continue;
    const chave = { accountId_atualizadoEm: { accountId: account.id, atualizadoEm: saldo.saldoPluggyAtualizadoEm } };
    await tx.saldoBancarioSnapshot.upsert({
      where: chave,
      create: { accountId: account.id, atualizadoEm: saldo.saldoPluggyAtualizadoEm,
        observadoEm: new Date(), itemId, subtipo: conta.subtype ?? null, centavos: saldo.saldoPluggyCentavos,
        extratoDesde: extratoDesde ? new Date(extratoDesde) : null },
      update: { itemId, subtipo: conta.subtype ?? null,
        // O fim da cobertura só avança junto com uma nova coleta de extrato.
        ...(extratoDesde && { observadoEm: new Date(), extratoDesde: new Date(extratoDesde) }) },
    });
  }
}

@Injectable()
export class SaldosPluggyService {
  constructor(private readonly prisma: PrismaService) {}

  async atualizar() {
    const cliente = clientePluggyConfigurado();
    if (!cliente) throw new ServiceUnavailableException("credenciais da Pluggy não configuradas");
    const userId = await usuarioAtualId(this.prisma);
    const itens = await itensConfigurados(this.prisma, userId);
    const contas = new Map<string, { conta: PluggyConta; itemId: string }>();
    let falhas = 0;
    for (const itemId of itens.keys()) {
      try {
        for (const conta of await cliente.contas(itemId)) {
          const anterior = contas.get(conta.id)?.conta;
          if (anterior && (Date.parse(anterior.updatedAt ?? "") || 0) > (Date.parse(conta.updatedAt ?? "") || 0)) continue;
          if (saldoInformado(conta)) contas.set(conta.id, { conta, itemId });
        }
      } catch (erro) {
        if (!(erro instanceof PluggyErro)) throw erro;
        falhas++;
      }
    }
    let atualizados = 0;
    await this.prisma.$transaction(async (tx) => {
      atualizados = await guardarSaldos(tx, userId, [...contas.values()].map(({ conta }) => conta));
      await guardarSnapshots(tx, userId, contas.values());
    });
    return { atualizados, falhas };
  }
}
