import { Injectable, Logger } from "@nestjs/common";
import type { OnApplicationBootstrap } from "@nestjs/common";
import { Cron } from "@nestjs/schedule";
import { Relogio } from "../../common/relogio";
import { DailyJob } from "./daily-job";

/** Dispara o job diário às 00:05 de São Paulo e na subida da API, para recuperar os dias com o computador desligado. */
@Injectable()
export class AgendaDoJob implements OnApplicationBootstrap {
  private readonly logger = new Logger(AgendaDoJob.name);

  constructor(
    private readonly job: DailyJob,
    private readonly relogio: Relogio,
  ) {}

  onApplicationBootstrap(): Promise<void> {
    return this.rodar();
  }

  @Cron("5 0 * * *", { name: "job-diario", timeZone: "America/Sao_Paulo" })
  async rodar(): Promise<void> {
    const hoje = this.relogio.hoje();
    // Falha do job não derruba a API: fica registrada e a próxima execução tenta de novo.
    try {
      const r = await this.job.executar(hoje);
      this.logger.log(
        `job diário de ${hoje}: ${r.previstasGeradas} previstas geradas, ${r.faturasFechadas} faturas fechadas, ` +
          `${r.lancamentosConfirmados} lançamentos confirmados, ${r.comprasQuitadas} compras quitadas`,
      );
    } catch (erro: unknown) {
      this.logger.error(`job diário de ${hoje} falhou`, erro instanceof Error ? erro.stack : String(erro));
    }
  }
}
