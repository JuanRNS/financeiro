import { BadRequestException, Injectable, ServiceUnavailableException } from "@nestjs/common";
import type { DataISO } from "@financeiro/shared";
import { usuarioAtualId } from "../../common/current-user";
import { PrismaService } from "../../common/prisma.service";
import { Relogio } from "../../common/relogio";
import { classificarMovimentos, datasProximas } from "./classificar-movimentos";
import type { Movimento, MovimentoClassificado } from "./classificar-movimentos";
import { identificarInstituicao, itensConfigurados } from "./itens-configurados";
import { clientePluggyConfigurado, PluggyErro } from "./pluggy.client";
import type { PluggyConta, PluggyFatura } from "./pluggy.tipos";

@Injectable()
export class PreviaSincronizacaoService {
  constructor(private readonly prisma: PrismaService, private readonly relogio: Relogio) {}

  async consultar(inicio: DataISO) {
    const userId = await usuarioAtualId(this.prisma);
    return this.consultarItens(inicio, await itensConfigurados(this.prisma, userId));
  }

  async consultarItens(inicio: DataISO, itens: ReadonlyMap<string, string | null>) {
    return (await this.coletar(inicio, itens)).resumo;
  }

  async coletar(inicio: DataISO, itens: ReadonlyMap<string, string | null>, incluirFaturas = false) {
    const hoje = this.relogio.hoje();
    if (inicio > hoje) throw new BadRequestException("a data inicial não pode ser futura");
    const cliente = clientePluggyConfigurado();
    if (!cliente) throw new ServiceUnavailableException("credenciais da Pluggy não configuradas");
    const instituicoes = new Set<string>();
    const instituicoesRepetidas = new Set<string>();
    const contasConsultadas = new Set<string>();
    const movimentos: Movimento[] = [];
    const contasBancarias: PluggyConta[] = [];
    const origemPorConta = new Map<string, { conta: PluggyConta; itemId: string; instituicao: string; faturas: PluggyFatura[] }>();
    let falhas = 0;
    let conexoesSemContas = 0;
    for (const [itemId, nome] of itens) {
      try {
        const contas = await cliente.contas(itemId);
        contasBancarias.push(...contas.filter(({ type }) => type === "BANK"));
        const instituicao = identificarInstituicao(contas) ?? nome;
        if (instituicao) {
          if (instituicoes.has(instituicao)) instituicoesRepetidas.add(instituicao);
          instituicoes.add(instituicao);
        }
        if (!contas.length) conexoesSemContas++;
        for (const conta of contas) {
          if (contasConsultadas.has(conta.id) || conta.currencyCode !== "BRL" || !["BANK", "CREDIT"].includes(conta.type)) continue;
          try {
            const registros = await cliente.transacoes(conta.id, inicio);
            const faturas = incluirFaturas && conta.type === "CREDIT" ? await cliente.faturas(conta.id) : [];
            contasConsultadas.add(conta.id);
            origemPorConta.set(conta.id, { conta, itemId, instituicao: instituicao ?? "Meu Pluggy", faturas });
            movimentos.push(...registros.map((transacao) => ({ conta, transacao })));
          } catch (erro) {
            if (!(erro instanceof PluggyErro)) throw erro;
            falhas++;
          }
        }
      } catch (erro) {
        if (!(erro instanceof PluggyErro)) throw erro;
        falhas++;
      }
    }
    const primeiraPassagem = classificarMovimentos(movimentos, inicio, hoje);
    const pagamentos = primeiraPassagem.filter((registro) => registro.tipo === "pagamento_cartao");
    const classificados = primeiraPassagem.map((registro): MovimentoClassificado => {
      if (registro.tipo === "gasto" && origemPorConta.get(registro.contaId)?.conta.type === "BANK" &&
          pagamentos.some((pagamento) => pagamento.centavos === registro.centavos && datasProximas(pagamento.data, registro.data))) {
        return { id: registro.id, tipo: "revisao", motivo: "possivel_pagamento_de_fatura" };
      }
      return registro;
    });
    const pendencias: Record<string, number> = {};
    const totais = { receitas: 0, gastos: 0, transferencias: 0, pagamentosCartao: 0 };
    for (const registro of classificados) {
      switch (registro.tipo) {
        case "receita": totais.receitas++; break;
        case "gasto": totais.gastos++; break;
        case "transferencia": totais.transferencias++; break;
        case "pagamento_cartao": totais.pagamentosCartao++; break;
        case "revisao": pendencias[registro.motivo] = (pendencias[registro.motivo] ?? 0) + 1; break;
      }
    }
    return {
      movimentos, contasBancarias, origemPorConta, classificados,
      resumo: { inicio, contasConsultadas: contasConsultadas.size, totais, pendencias,
        falhas, conexoesSemContas, instituicoesRepetidas: [...instituicoesRepetidas] },
    };
  }
}
