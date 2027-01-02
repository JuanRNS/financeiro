import { Injectable, Logger } from "@nestjs/common";
import { Cron } from "@nestjs/schedule";
import { ConfiguracoesPluggyService, horarioPluggy } from "./configuracoes-pluggy.service";
import { FaturasPluggyService } from "./faturas-pluggy.service";

@Injectable()
export class AgendaFaturasPluggy {
  private readonly logger = new Logger(AgendaFaturasPluggy.name);

  constructor(
    private readonly faturas: FaturasPluggyService,
    private readonly configuracoes: ConfiguracoesPluggyService,
  ) {}

  @Cron("* * * * *", { name: "faturas-pluggy", waitForCompletion: true })
  async consultar(): Promise<void> {
    const horario = horarioPluggy(new Date());
    try {
      const { horariosFaturas } = await this.configuracoes.obter();
      if (!horariosFaturas.includes(horario)) return;
      const r = await this.faturas.consultar();
      if (r.consultados || r.falhas) {
        this.logger.log(`Faturas Pluggy: ${r.consultados} cartões consultados, ${r.faturas} faturas, ${r.falhas} falhas`);
      }
    } catch {
      this.logger.error("Falha na consulta agendada de faturas da Pluggy");
    }
  }
}
