import { centavosPluggy } from "./centavos-pluggy";
import { BadGatewayException, BadRequestException, ConflictException, Injectable, NotFoundException, ServiceUnavailableException } from "@nestjs/common";
import { mesDe } from "@financeiro/shared";
import type { ConsultaEntradasPluggyDados, ContasEntradasPluggy, EntradaPluggy, ImportacaoEntradasPluggy, ImportarEntradasPluggyDados } from "@financeiro/shared";
import { z } from "zod";
import { usuarioAtualId } from "../../common/current-user";
import { PrismaService } from "../../common/prisma.service";
import { Relogio } from "../../common/relogio";
import { paraDate } from "../transactions/datas";
import { identificarInstituicao, itensConfigurados } from "./itens-configurados";
import { clientePluggyConfigurado, PluggyErro } from "./pluggy.client";
import type { PluggyConta, PluggyTransacao } from "./pluggy.tipos";
import { ehSaqueCartaoPix } from "./saque-cartao-pix";

const DIA_MS = 86_400_000;
const dataISO = z.iso.date();

function contaBancaria(conta: PluggyConta): boolean {
  return conta.type === "BANK" && conta.currencyCode === "BRL";
}

function prepararEntrada(transacao: PluggyTransacao, { inicio, fim }: ConsultaEntradasPluggyDados) {
  if (transacao.status !== "POSTED" || transacao.type !== "CREDIT" || !transacao.id ||
      ehSaqueCartaoPix(transacao.description)) return null;
  const data = dataISO.safeParse(transacao.date.slice(0, 10)).data;
  if (!data || data < inicio || data > fim) return null;
  const valor = transacao.amountInAccountCurrency ?? (transacao.currencyCode === "BRL" ? transacao.amount : null);
  const valorCentavos = valor === null ? 0 : centavosPluggy(valor);
  if (valorCentavos <= 0 || valorCentavos > 2_147_483_647) return null;
  return { id: transacao.id, valorCentavos, data, descricao: transacao.description?.trim() || "Entrada bancária" };
}

function clienteObrigatorio() {
  const cliente = clientePluggyConfigurado();
  if (!cliente) throw new ServiceUnavailableException("credenciais da Pluggy não configuradas");
  return cliente;
}

@Injectable()
export class EntradasPluggyService {
  constructor(private readonly prisma: PrismaService, private readonly relogio: Relogio) {}

  async contas(): Promise<ContasEntradasPluggy> {
    const userId = await usuarioAtualId(this.prisma);
    const itens = await itensConfigurados(this.prisma, userId);
    const cliente = clienteObrigatorio();
    const contas: ContasEntradasPluggy["contas"] = [];
    let falhas = 0;
    const vistas = new Set<string>();
    for (const [itemId, nome] of itens) {
      try {
        const dados = await cliente.contas(itemId);
        const instituicao = nome ?? identificarInstituicao(dados) ?? "Meu Pluggy";
        for (const conta of dados.filter(contaBancaria)) {
          if (vistas.has(conta.id)) continue;
          vistas.add(conta.id);
          contas.push({ itemId, id: conta.id, instituicao, nome: conta.name, final: conta.number?.replace(/\D/g, "").slice(-4) || null });
        }
      } catch (erro) {
        if (!(erro instanceof PluggyErro)) throw erro;
        falhas++;
      }
    }
    return { contas, falhas };
  }

  async consultar(dados: ConsultaEntradasPluggyDados): Promise<EntradaPluggy[]> {
    const userId = await usuarioAtualId(this.prisma);
    const entradas = await this.buscar(userId, dados);
    if (!entradas.size) return [];
    const locais = await this.prisma.transaction.findMany({
      where: {
        userId,
        OR: [
          { origem: "pluggy", externalId: { in: [...entradas.keys()] } },
          {
            status: { not: "cancelada" },
            dataCompra: { gte: new Date(+paraDate(dados.inicio) - 3 * DIA_MS), lte: new Date(+paraDate(dados.fim) + 3 * DIA_MS) },
            OR: [{ accountId: dados.contaId, tipo: "receita" }, { contaDestinoId: dados.contaId, tipo: "transferencia" }],
          },
        ],
      },
      select: { accountId: true, contaDestinoId: true, tipo: true, status: true, origem: true, externalId: true, valorCentavos: true, dataCompra: true },
    });
    const importadas = new Set(locais.filter(({ origem }) => origem === "pluggy").map(({ externalId }) => externalId));
    const datasPorValor = new Map<number, number[]>();
    for (const local of locais) {
      if (local.status === "cancelada" ||
          !(local.tipo === "receita" && local.accountId === dados.contaId ||
            local.tipo === "transferencia" && local.contaDestinoId === dados.contaId)) continue;
      const datas = datasPorValor.get(local.valorCentavos) ?? [];
      datas.push(+local.dataCompra);
      datasPorValor.set(local.valorCentavos, datas);
    }
    return [...entradas.values()]
      .filter(({ id }) => !importadas.has(id))
      .map((entrada) => ({
        ...entrada,
        possivelDuplicata: (datasPorValor.get(entrada.valorCentavos) ?? [])
          .some((data) => Math.abs(data - +paraDate(entrada.data)) <= 3 * DIA_MS),
      }))
      .sort((a, b) => b.data.localeCompare(a.data));
  }

  async importar(dados: ImportarEntradasPluggyDados): Promise<ImportacaoEntradasPluggy> {
    const userId = await usuarioAtualId(this.prisma);
    const categoria = await this.prisma.category.findFirst({
      where: { id: dados.categoriaId, userId, tipo: "receita" },
      select: { id: true },
    });
    if (!categoria) throw new NotFoundException("categoria de receita não encontrada");

    const entradas = await this.buscar(userId, dados);
    const selecionadas = new Map(dados.entradas.map((entrada) => [entrada.id, entrada]));
    const registros = [...selecionadas.values()].map((esperada) => {
      const confirmada = entradas.get(esperada.id);
      if (!confirmada || confirmada.valorCentavos !== esperada.valorCentavos || confirmada.data !== esperada.data) {
        throw new ConflictException("As entradas do banco mudaram. Consulte novamente antes de importar.");
      }
      return {
        userId, accountId: dados.contaId, categoryId: categoria.id,
        tipo: "receita" as const, status: "confirmada" as const, origem: "pluggy" as const,
        externalId: confirmada.id, valorCentavos: confirmada.valorCentavos, descricao: confirmada.descricao,
        dataCompra: paraDate(confirmada.data), mesCompetencia: mesDe(confirmada.data),
      };
    });
    const { count } = await this.prisma.transaction.createMany({ data: registros, skipDuplicates: true });
    return { importadas: count, jaImportadas: registros.length - count };
  }

  private async buscar(userId: string, dados: ConsultaEntradasPluggyDados) {
    const { inicio, fim, contaId } = dados;
    if (inicio > fim || fim > this.relogio.hoje() || +paraDate(fim) - +paraDate(inicio) > 92 * DIA_MS) {
      throw new BadRequestException("Informe um período válido de até 93 dias, sem datas futuras.");
    }
    const contaLocal = await this.prisma.account.findFirst({
      where: { id: contaId, userId, ativo: true, tipo: "corrente" }, select: { id: true },
    });
    if (!contaLocal) throw new NotFoundException("conta corrente de destino não encontrada");

    const itemId = dados.itemId.toLowerCase();
    if (!(await itensConfigurados(this.prisma, userId)).has(itemId)) {
      throw new NotFoundException("conexão Pluggy ativa não encontrada");
    }
    const cliente = clienteObrigatorio();
    try {
      const contas = await cliente.contas(itemId);
      if (!contas.some((conta) => conta.id === dados.contaPluggyId && contaBancaria(conta))) {
        throw new NotFoundException("conta bancária em reais não encontrada nessa conexão");
      }
      const transacoes = await cliente.transacoes(dados.contaPluggyId, inicio);
      const entradas = transacoes.map((transacao) => prepararEntrada(transacao, dados));
      return new Map(entradas.flatMap((entrada) => entrada ? [[entrada.id, entrada]] as const : []));
    } catch (erro) {
      if (erro instanceof PluggyErro) throw new BadGatewayException("não foi possível consultar as entradas na Pluggy");
      throw erro;
    }
  }
}
