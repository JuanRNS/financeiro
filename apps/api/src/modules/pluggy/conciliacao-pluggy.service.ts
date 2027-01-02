import { BadRequestException, ConflictException, Injectable, NotFoundException } from "@nestjs/common";
import { mesDe } from "@financeiro/shared";
import type { ConciliacaoPluggyDados, OpcoesConciliacaoPluggy, PendenciaPluggy } from "@financeiro/shared";
import { usuarioAtualId } from "../../common/current-user";
import { PrismaService } from "../../common/prisma.service";
import { Relogio } from "../../common/relogio";
import type { PluggyMovimento, Prisma } from "../../generated/prisma/client";
import { paraDataISO } from "../transactions/datas";
import { ehSaqueCartaoPix } from "./saque-cartao-pix";

export const MOTIVOS_RESOLVIDOS = ["lancado", "transferencia_vinculada"];
const JANELA_MS = 3 * 86_400_000;
const PAGAMENTO_SEM_ORIGEM = "pagamento_cartao_sem_origem_confirmada";

type ContaVinculada = { id: string; cartao: boolean };
type MovimentoValidado = PluggyMovimento & { data: Date; centavos: number };

function camposPublicos({ externalId, contaNome, data, centavos, descricao, motivo }: PluggyMovimento): PendenciaPluggy {
  return { externalId, contaNome, data: data?.toISOString() ?? null, centavos, descricao, motivo };
}

function valido(movimento: PluggyMovimento, hoje: string): movimento is MovimentoValidado {
  return !!movimento.data && paraDataISO(movimento.data) <= hoje && movimento.centavos !== null &&
    movimento.centavos !== 0 && Math.abs(movimento.centavos) <= 2_147_483_647 && movimento.motivo !== "sinal_inconsistente";
}

function tipoIndividual(movimento: MovimentoValidado, conta: ContaVinculada): OpcoesConciliacaoPluggy["tipoIndividual"] {
  if (conta.cartao) return null;
  return movimento.centavos > 0 && !ehSaqueCartaoPix(movimento.descricao) ? "receita" : "gasto";
}

function tipoDoPar(a: MovimentoValidado, contaA: ContaVinculada, b: MovimentoValidado, contaB: ContaVinculada): "transferencia" | "pagamento_cartao" | null {
  if (a.externalId === b.externalId || contaA.id === contaB.id || Math.abs(+a.data - +b.data) > JANELA_MS) return null;
  if (ehSaqueCartaoPix(a.descricao) || ehSaqueCartaoPix(b.descricao)) return null;
  if (!contaA.cartao && !contaB.cartao && a.centavos === -b.centavos) return "transferencia";
  if (contaA.cartao === contaB.cartao || a.centavos >= 0 || b.centavos !== a.centavos) return null;
  const cartao = contaA.cartao ? a : b;
  return cartao.motivo === PAGAMENTO_SEM_ORIGEM ? "pagamento_cartao" : null;
}

@Injectable()
export class ConciliacaoPluggyService {
  constructor(private readonly prisma: PrismaService, private readonly relogio: Relogio) {}

  async opcoes(externalId: string): Promise<OpcoesConciliacaoPluggy> {
    const userId = await usuarioAtualId(this.prisma);
    const movimento = await this.pendente(this.prisma, userId, externalId);
    const hoje = this.relogio.hoje();
    if (!valido(movimento, hoje)) return { tipoIndividual: null, contrapartes: [] };
    const alternativas = await this.prisma.pluggyMovimento.findMany({
      where: {
        userId, externalId: { not: externalId }, motivo: { notIn: MOTIVOS_RESOLVIDOS },
        contaId: { not: movimento.contaId }, centavos: { in: [movimento.centavos, -movimento.centavos] },
        data: { gte: new Date(+movimento.data - JANELA_MS), lte: new Date(+movimento.data + JANELA_MS) },
      },
      orderBy: [{ data: "desc" }, { externalId: "asc" }],
    });
    const contas = await this.contas(this.prisma, userId, [movimento, ...alternativas]);
    const conta = contas.get(movimento.contaId);
    if (!conta) return { tipoIndividual: null, contrapartes: [] };

    const vinculados = await this.prisma.transaction.findMany({
      where: { userId, origem: "pluggy", externalId: { in: [externalId, ...alternativas.map((item) => item.externalId)] } },
      select: { externalId: true },
    });
    const jaLancados = new Set(vinculados.map((item) => item.externalId));
    if (jaLancados.has(externalId)) return { tipoIndividual: null, contrapartes: [] };
    const contrapartes = alternativas.flatMap<OpcoesConciliacaoPluggy["contrapartes"][number]>((item) => {
      const contraparte = contas.get(item.contaId);
      if (!contraparte || !valido(item, hoje) || jaLancados.has(item.externalId)) return [];
      const tipo = tipoDoPar(movimento, conta, item, contraparte);
      return tipo ? [{ ...camposPublicos(item), tipo }] : [];
    });
    return { tipoIndividual: tipoIndividual(movimento, conta), contrapartes };
  }

  async confirmar(externalId: string, dados: ConciliacaoPluggyDados) {
    const userId = await usuarioAtualId(this.prisma);
    return this.prisma.$transaction(async (tx) => {
      // A sincronização automática usa o mesmo bloqueio antes de escrever no extrato.
      await tx.$queryRaw`SELECT id FROM users WHERE id = ${userId} FOR UPDATE`;
      const movimento = await this.pendente(tx, userId, externalId);
      const hoje = this.relogio.hoje();
      if (!valido(movimento, hoje)) throw new BadRequestException("movimento sem data ou valor válido para conciliar");
      const outro = "contraparteId" in dados ? await this.pendente(tx, userId, dados.contraparteId) : null;
      const itens = outro ? [movimento, outro] : [movimento];
      const jaLancado = await tx.transaction.count({
        where: { userId, origem: "pluggy", externalId: { in: itens.map((item) => item.externalId) } },
      });
      if (jaLancado) throw new ConflictException("um dos movimentos já foi registrado");
      const contas = await this.contas(tx, userId, itens);
      const conta = contas.get(movimento.contaId);
      if (!conta) throw new BadRequestException("conta de origem indisponível no Financeiro");

      const base = { userId, origem: "pluggy" as const, status: "confirmada" as const };
      if ("categoriaId" in dados) {
        const individual = tipoIndividual(movimento, conta);
        if (!individual) throw new BadRequestException("use uma fatura ou um pagamento para conciliar movimentos de cartão");
        const estorno = dados.tipo === "estorno";
        if (estorno && individual !== "receita") throw new BadRequestException("só uma entrada bancária pode ser registrada como estorno");
        const tipo = estorno ? "gasto" : individual;
        const categoria = await tx.category.findFirst({ where: { id: dados.categoriaId, userId, tipo }, select: { id: true } });
        if (!categoria) throw new BadRequestException("selecione uma categoria compatível com o movimento");
        const lancamento = await tx.transaction.create({ data: {
          ...base, accountId: conta.id, categoryId: categoria.id, tipo, externalId,
          descricao: movimento.descricao, valorCentavos: estorno ? -movimento.centavos : Math.abs(movimento.centavos),
          dataCompra: movimento.data, mesCompetencia: mesDe(paraDataISO(movimento.data)),
        } });
        await tx.pluggyMovimento.update({ where: { userId_externalId: { userId, externalId } }, data: { motivo: "lancado" } });
        return { id: lancamento.id, tipo: estorno ? "estorno" : tipo };
      }

      const outraConta = outro && contas.get(outro.contaId);
      if (!outro || !outraConta || !valido(outro, hoje) || tipoDoPar(movimento, conta, outro, outraConta) !== dados.tipo) {
        throw new BadRequestException("a contraparte não é compatível com a conciliação");
      }
      const parteOrigem = dados.tipo === "pagamento_cartao" ? !conta.cartao : movimento.centavos < 0;
      const [origem, destino] = parteOrigem ? [conta, outraConta] : [outraConta, conta];
      const saida = parteOrigem ? movimento : outro;
      const lancamento = await tx.transaction.create({ data: {
        ...base, accountId: origem.id, contaDestinoId: destino.id, tipo: "transferencia", externalId: saida.externalId,
        descricao: dados.tipo === "pagamento_cartao" ? "Pagamento de cartão conciliado" : "Transferência bancária conciliada",
        valorCentavos: Math.abs(saida.centavos), dataCompra: saida.data, mesCompetencia: mesDe(paraDataISO(saida.data)),
      } });
      await tx.pluggyMovimento.updateMany({
        where: { userId, externalId: { in: itens.map((item) => item.externalId) } },
        data: { motivo: "transferencia_vinculada" },
      });
      return { id: lancamento.id, tipo: dados.tipo };
    });
  }

  private async pendente(tx: Prisma.TransactionClient, userId: string, externalId: string) {
    const movimento = await tx.pluggyMovimento.findUnique({ where: { userId_externalId: { userId, externalId } } });
    if (!movimento) throw new NotFoundException("pendência não encontrada");
    if (MOTIVOS_RESOLVIDOS.includes(movimento.motivo)) throw new ConflictException("este movimento já foi conciliado");
    return movimento;
  }

  private async contas(tx: Prisma.TransactionClient, userId: string, movimentos: PluggyMovimento[]) {
    const ids = [...new Set(movimentos.map((movimento) => movimento.contaId))];
    const contas = await tx.account.findMany({
      where: { userId, ativo: true, OR: [{ pluggyContaId: { in: ids } }, { creditCard: { pluggyId: { in: ids } } }] },
      select: { id: true, tipo: true, pluggyContaId: true, creditCard: { select: { pluggyId: true } } },
    });
    const vinculadas = new Map<string, ContaVinculada>();
    for (const conta of contas) {
      const pluggyId = conta.tipo === "cartao" ? conta.creditCard?.pluggyId : conta.pluggyContaId;
      if (pluggyId) vinculadas.set(pluggyId, { id: conta.id, cartao: conta.tipo === "cartao" });
    }
    return vinculadas;
  }
}
