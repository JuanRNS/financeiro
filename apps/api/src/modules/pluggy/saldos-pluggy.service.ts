import { Injectable, ServiceUnavailableException } from "@nestjs/common";
import { z } from "zod";
import { usuarioAtualId } from "../../common/current-user";
import { PrismaService } from "../../common/prisma.service";
import { itensConfigurados } from "./itens-configurados";
import { clientePluggyConfigurado, PluggyErro } from "./pluggy.client";
import type { PluggyConta } from "./pluggy.tipos";

const dataHora = z.iso.datetime({ offset: true });

export function saldoInformado(conta: PluggyConta) {
  if (conta.type !== "BANK" || conta.currencyCode !== "BRL" || conta.balance == null) return null;
  const saldoPluggyCentavos = Math.round(conta.balance * 100);
  if (!Number.isInteger(saldoPluggyCentavos) || saldoPluggyCentavos < -2_147_483_648 || saldoPluggyCentavos > 2_147_483_647) return null;
  const data = dataHora.safeParse(conta.updatedAt).data;
  return { saldoPluggyCentavos, saldoPluggyAtualizadoEm: data ? new Date(data) : null };
}

export async function guardarSaldos(prisma: PrismaService, userId: string, contas: Iterable<PluggyConta>): Promise<number> {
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

@Injectable()
export class SaldosPluggyService {
  constructor(private readonly prisma: PrismaService) {}

  async atualizar() {
    const cliente = clientePluggyConfigurado();
    if (!cliente) throw new ServiceUnavailableException("credenciais da Pluggy não configuradas");
    const userId = await usuarioAtualId(this.prisma);
    const itens = await itensConfigurados(this.prisma, userId);
    const contas = new Map<string, PluggyConta>();
    let falhas = 0;
    for (const itemId of itens.keys()) {
      try {
        for (const conta of await cliente.contas(itemId)) {
          const anterior = contas.get(conta.id);
          if (anterior && (Date.parse(anterior.updatedAt ?? "") || 0) > (Date.parse(conta.updatedAt ?? "") || 0)) continue;
          if (saldoInformado(conta)) contas.set(conta.id, conta);
        }
      } catch (erro) {
        if (!(erro instanceof PluggyErro)) throw erro;
        falhas++;
      }
    }
    const atualizados = await guardarSaldos(this.prisma, userId, contas.values());
    return { atualizados, falhas };
  }
}
