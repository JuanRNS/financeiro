import { Injectable } from "@nestjs/common";
import { lancamentoCriarSchema, parcelamentoCriarSchema, recorrenciaCriarSchema } from "@financeiro/shared";
import { ZodPipe } from "../../common/zod.pipe";
import { InstallmentsService } from "../installments/installments.service";
import { RecurrencesService } from "../recurrences/recurrences.service";
import { TransactionsService } from "../transactions/transactions.service";
import type { RascunhoResolvido } from "./rascunho";
import type { Resultado } from "./tipos";

// O bot não passa pelo pipe HTTP: valida com os mesmos schemas antes de chamar os serviços.
const validarLancamento = new ZodPipe(lancamentoCriarSchema);
const validarParcelamento = new ZodPipe(parcelamentoCriarSchema);
const validarRecorrencia = new ZodPipe(recorrenciaCriarSchema);

/** Grava o rascunho confirmado pelo serviço certo (origem `bot`) e desfaz o que foi gravado. */
@Injectable()
export class ConfirmacaoService {
  constructor(
    private readonly lancamentos: TransactionsService,
    private readonly parcelamentos: InstallmentsService,
    private readonly recorrencias: RecurrencesService,
  ) {}

  /** Erros de regra chegam como `HttpException` dos serviços (ou do pipe) com a mensagem para o usuário. */
  async criar(r: RascunhoResolvido): Promise<Resultado> {
    const comuns = { accountId: r.conta.id, categoryId: r.categoria.id, descricao: r.descricao };
    if (r.forma === "parcelado") {
      const input = validarParcelamento.transform({
        ...comuns,
        totalCentavos: r.valorCentavos,
        qtdParcelas: r.parcelas,
        parcelasPagas: r.parcelasPagas,
        dataCompra: r.data,
      });
      return { tipo: "parcelamento", id: (await this.parcelamentos.criar(input, "bot")).id };
    }
    if (r.forma === "recorrente") {
      const input = validarRecorrencia.transform({ ...comuns, valorCentavos: r.valorCentavos, diaDoMes: Number(r.data.slice(8, 10)), inicio: r.data });
      return { tipo: "recorrencia", id: (await this.recorrencias.criar(input)).id };
    }
    const input = validarLancamento.transform({ ...comuns, tipo: r.tipo, valorCentavos: r.valorCentavos, dataCompra: r.data });
    return { tipo: "transacao", id: (await this.lancamentos.criar(input, "bot")).id };
  }

  async desfazer(resultado: Resultado): Promise<void> {
    if (resultado.tipo === "parcelamento") await this.parcelamentos.cancelar(resultado.id);
    else if (resultado.tipo === "recorrencia") await this.recorrencias.cancelar(resultado.id);
    else await this.lancamentos.cancelar(resultado.id);
  }
}
