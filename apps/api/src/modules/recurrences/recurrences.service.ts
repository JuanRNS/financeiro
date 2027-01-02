import { BadRequestException, ConflictException, Injectable, Logger, NotFoundException } from "@nestjs/common";
import { compararDatas, mesDe, mesReferenciaDaCompra, ocorrenciasDevidas } from "@financeiro/shared";
import type { DataISO, RecorrenciaAtualizar, RecorrenciaCriar } from "@financeiro/shared";
import { usuarioAtualId } from "../../common/current-user";
import { PrismaService } from "../../common/prisma.service";
import { Relogio } from "../../common/relogio";
import type { Category, Prisma } from "../../generated/prisma/client";
import { buscarContaAtiva } from "../transactions/contas";
import { paraDataISO, paraDate } from "../transactions/datas";
import { InvoicesService } from "../transactions/invoices.service";
import { COM_CONTA_E_CATEGORIA, paraRecorrenciaResposta } from "./respostas";
import type { RecorrenciaCompleta, RecorrenciaResposta } from "./respostas";

// A recorrência não guarda a origem; as linhas geradas pelo sistema ficam como "web".
const ORIGEM_DAS_LINHAS = "web";

/** Linhas ainda não realizadas e fora de fatura fechada ou paga: as únicas que edições e cancelamento podem tocar. */
const previstasFuturas = (recurrenceId: string, hoje: DataISO) =>
  ({
    recurrenceId,
    liquidacoes: { none: {} },
    status: "prevista",
    dataCompra: { gte: paraDate(hoje) },
    OR: [{ invoiceId: null }, { invoice: { status: "aberta" } }],
  }) satisfies Prisma.TransactionWhereInput;

@Injectable()
export class RecurrencesService {
  private readonly logger = new Logger(RecurrencesService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly faturas: InvoicesService,
    private readonly relogio: Relogio,
  ) {}

  async listar(): Promise<RecorrenciaResposta[]> {
    const userId = await usuarioAtualId(this.prisma);
    const recorrencias = await this.prisma.recurrence.findMany({
      where: { userId },
      include: COM_CONTA_E_CATEGORIA,
      orderBy: [{ status: "asc" }, { diaDoMes: "asc" }, { createdAt: "asc" }],
    });
    return recorrencias.map(paraRecorrenciaResposta);
  }

  /** O tipo (gasto ou receita) vem da categoria; já gera as previstas do mês atual e do próximo. */
  async criar(input: RecorrenciaCriar): Promise<RecorrenciaResposta> {
    const userId = await usuarioAtualId(this.prisma);
    const conta = await buscarContaAtiva(this.prisma, userId, input.accountId);
    const categoria = await this.buscarCategoria(userId, input.categoryId);
    if (categoria.tipo === "receita" && conta.tipo === "cartao") {
      throw new BadRequestException("cartão não aceita receita: estornos ficam fora do MVP");
    }
    return this.prisma.$transaction(async (tx) => {
      const recorrencia = await tx.recurrence.create({
        data: {
          userId,
          accountId: conta.id,
          categoryId: categoria.id,
          descricao: input.descricao,
          valorCentavos: input.valorCentavos,
          diaDoMes: input.diaDoMes,
          intervaloMeses: input.intervaloMeses ?? 1,
          inicio: paraDate(input.inicio),
          fim: input.fim === undefined ? null : paraDate(input.fim),
        },
        include: COM_CONTA_E_CATEGORIA,
      });
      await this.gerar(tx, recorrencia, this.relogio.hoje());
      return paraRecorrenciaResposta(recorrencia);
    });
  }

  /** Mudanças valem para a recorrência e as previstas futuras; linhas confirmadas nunca mudam. */
  async atualizar(id: string, dados: RecorrenciaAtualizar): Promise<RecorrenciaResposta> {
    const atual = await this.buscarAtiva(id);
    if (dados.categoryId !== undefined) {
      const categoria = await this.buscarCategoria(atual.userId, dados.categoryId);
      if (categoria.tipo !== atual.category.tipo) {
        throw new BadRequestException(`a categoria é de ${categoria.tipo} e a recorrência é de ${atual.category.tipo}`);
      }
    }
    const { fim } = dados;
    if (fim !== undefined && fim !== null && compararDatas(fim, paraDataISO(atual.inicio)) < 0) {
      throw new BadRequestException("o fim não pode ser anterior ao início");
    }
    const campos = {
      ...(dados.categoryId !== undefined && { categoryId: dados.categoryId }),
      ...(dados.descricao !== undefined && { descricao: dados.descricao }),
      ...(dados.valorCentavos !== undefined && { valorCentavos: dados.valorCentavos }),
    };
    const hoje = this.relogio.hoje();
    return this.prisma.$transaction(async (tx) => {
      // A condição no update impede sobrescrever um cancelamento concorrente.
      const alteradas = await tx.recurrence.updateMany({
        where: { id, status: "ativa" },
        data: {
          ...campos,
          ...(dados.diaDoMes !== undefined && { diaDoMes: dados.diaDoMes }),
          ...(dados.intervaloMeses !== undefined && { intervaloMeses: dados.intervaloMeses }),
          ...(fim !== undefined && { fim: fim === null ? null : paraDate(fim) }),
        },
      });
      if (alteradas.count === 0) throw new ConflictException("recorrência já cancelada");
      const recorrencia = await tx.recurrence.findUniqueOrThrow({ where: { id }, include: COM_CONTA_E_CATEGORIA });
      if (dados.diaDoMes !== undefined || dados.intervaloMeses !== undefined || fim !== undefined) {
        // Apagar em vez de cancelar: a linha cancelada ocuparia o mês da ocorrência e impediria a nova.
        await tx.transaction.deleteMany({ where: previstasFuturas(id, hoje) });
        await this.gerar(tx, recorrencia, hoje);
      } else {
        await tx.transaction.updateMany({ where: previstasFuturas(id, hoje), data: campos });
      }
      return paraRecorrenciaResposta(recorrencia);
    });
  }

  async cancelar(id: string): Promise<RecorrenciaResposta> {
    await this.buscarAtiva(id);
    return this.prisma.$transaction(async (tx) => {
      // A condição no update impede dois cancelamentos concorrentes.
      const marcadas = await tx.recurrence.updateMany({ where: { id, status: "ativa" }, data: { status: "cancelada" } });
      if (marcadas.count === 0) throw new ConflictException("recorrência já cancelada");
      await tx.transaction.updateMany({ where: previstasFuturas(id, this.relogio.hoje()), data: { status: "cancelada" } });
      return paraRecorrenciaResposta(await tx.recurrence.findUniqueOrThrow({ where: { id }, include: COM_CONTA_E_CATEGORIA }));
    });
  }

  /** Garante as previstas do mês de `hoje` e do seguinte para toda recorrência ativa; devolve quantas criou. */
  async gerarPrevistas(hoje: DataISO): Promise<number> {
    const recorrencias = await this.prisma.recurrence.findMany({
      where: { status: "ativa", account: { ativo: true } },
      include: COM_CONTA_E_CATEGORIA,
    });
    let criadas = 0;
    for (const recorrencia of recorrencias) {
      // Uma recorrência com problema não impede as demais nem o resto do job.
      try {
        criadas += await this.prisma.$transaction((tx) => this.gerar(tx, recorrencia, hoje));
      } catch (erro: unknown) {
        this.logger.error(`falha ao gerar previstas da recorrência ${recorrencia.id}`, erro instanceof Error ? erro.stack : String(erro));
      }
    }
    return criadas;
  }

  /**
   * Idempotente pelo mês da ocorrência: pula o mês em que a recorrência já tem linha, em qualquer status
   * (no cartão, duas ocorrências podem cair na mesma fatura). A unicidade (recorrência, data) é a rede de segurança.
   */
  private async gerar(tx: Prisma.TransactionClient, recorrencia: RecorrenciaCompleta, hoje: DataISO): Promise<number> {
    const devidas = ocorrenciasDevidas(
      {
        diaDoMes: recorrencia.diaDoMes,
        inicio: paraDataISO(recorrencia.inicio),
        fim: recorrencia.fim && paraDataISO(recorrencia.fim),
        intervaloMeses: recorrencia.intervaloMeses,
      },
      hoje,
    );
    const [primeira] = devidas;
    if (!primeira) return 0;
    const existentes = await tx.transaction.findMany({
      where: { recurrenceId: recorrencia.id, dataCompra: { gte: paraDate(`${mesDe(primeira.data)}-01`) } },
      select: { dataCompra: true },
    });
    const mesesOcupados = new Set(existentes.map((t) => mesDe(paraDataISO(t.dataCompra))));
    const ocorrencias = devidas.filter((o) => !mesesOcupados.has(mesDe(o.data)));
    const cartao = recorrencia.account.creditCard;
    const linhas: Prisma.TransactionCreateManyInput[] = [];
    for (const ocorrencia of ocorrencias) {
      const linha = {
        userId: recorrencia.userId,
        accountId: recorrencia.accountId,
        categoryId: recorrencia.categoryId,
        recurrenceId: recorrencia.id,
        tipo: recorrencia.category.tipo,
        valorCentavos: recorrencia.valorCentavos,
        descricao: recorrencia.descricao,
        dataCompra: paraDate(ocorrencia.data),
        mesCompetencia: ocorrencia.mesCompetencia,
        status: "prevista",
        origem: ORIGEM_DAS_LINHAS,
      } satisfies Prisma.TransactionCreateManyInput;
      if (!cartao) {
        linhas.push(linha);
        continue;
      }
      const fatura = await this.faturas.buscarOuCriar(tx, recorrencia.accountId, mesReferenciaDaCompra(ocorrencia.data, cartao));
      // Fatura paga não recebe lançamentos novos: a ocorrência é pulada.
      if (fatura.status === "paga") {
        this.logger.warn(
          `recorrência ${recorrencia.id}: ocorrência de ${ocorrencia.data} pulada, a fatura ${fatura.mesReferencia} já está paga`,
        );
        continue;
      }
      linhas.push({ ...linha, invoiceId: fatura.id, mesCompetencia: fatura.mesReferencia });
    }
    return (await tx.transaction.createMany({ data: linhas, skipDuplicates: true })).count;
  }

  private async buscarAtiva(id: string): Promise<RecorrenciaCompleta> {
    const userId = await usuarioAtualId(this.prisma);
    const recorrencia = await this.prisma.recurrence.findFirst({ where: { id, userId }, include: COM_CONTA_E_CATEGORIA });
    if (!recorrencia) throw new NotFoundException("recorrência não encontrada");
    if (recorrencia.status === "cancelada") throw new ConflictException("recorrência já cancelada");
    return recorrencia;
  }

  private async buscarCategoria(userId: string, id: string): Promise<Category> {
    const categoria = await this.prisma.category.findFirst({ where: { id, userId } });
    if (!categoria) throw new NotFoundException("categoria não encontrada");
    return categoria;
  }
}
