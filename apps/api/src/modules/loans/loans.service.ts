import { Injectable } from "@nestjs/common";
import type { ContratoCredito, ContratoCreditoDados } from "@financeiro/shared";
import { usuarioAtualId } from "../../common/current-user";
import { PrismaService } from "../../common/prisma.service";
import type { Loan } from "../../generated/prisma/client";
import { paraDataISO, paraDate } from "../transactions/datas";

export function dadosDoContrato(dados: ContratoCreditoDados) {
  return {
    ...dados,
    dataContrato: dados.dataContrato ? paraDate(dados.dataContrato) : null,
    dataVencimento: dados.dataVencimento ? paraDate(dados.dataVencimento) : null,
    dataQuitacao: dados.dataQuitacao ? paraDate(dados.dataQuitacao) : null,
  };
}

function resposta(contrato: Loan): ContratoCredito {
  const { id, instituicao, descricao, tipo, valorContratadoCentavos, saldoDevedorCentavos, proximaParcelaCentavos } = contrato;
  return {
    id, instituicao, descricao, tipo, valorContratadoCentavos, saldoDevedorCentavos, proximaParcelaCentavos,
    origem: contrato.pluggyId === null ? "manual" : "pluggy",
    dataContrato: contrato.dataContrato ? paraDataISO(contrato.dataContrato) : null,
    dataVencimento: contrato.dataVencimento ? paraDataISO(contrato.dataVencimento) : null,
    dataQuitacao: contrato.dataQuitacao ? paraDataISO(contrato.dataQuitacao) : null,
  };
}

@Injectable()
export class LoansService {
  constructor(private readonly prisma: PrismaService) {}

  async listar(): Promise<ContratoCredito[]> {
    const userId = await usuarioAtualId(this.prisma);
    const contratos = await this.prisma.loan.findMany({
      where: { userId, oculto: false },
      orderBy: [{ instituicao: "asc" }, { dataContrato: { sort: "desc", nulls: "last" } }, { id: "asc" }],
    });
    return contratos.map(resposta);
  }

  async criar(dados: ContratoCreditoDados): Promise<ContratoCredito> {
    const userId = await usuarioAtualId(this.prisma);
    return resposta(await this.prisma.loan.create({ data: { userId, ...dadosDoContrato(dados) } }));
  }

  async editar(id: string, dados: ContratoCreditoDados): Promise<ContratoCredito> {
    const userId = await usuarioAtualId(this.prisma);
    return resposta(await this.prisma.loan.update({
      where: { id, userId, pluggyId: null },
      data: dadosDoContrato(dados),
    }));
  }
}
