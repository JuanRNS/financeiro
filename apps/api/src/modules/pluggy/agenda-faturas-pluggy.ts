import { Injectable, Logger } from "@nestjs/common";
import { Cron } from "@nestjs/schedule";
import { FaturasPluggyService } from "./faturas-pluggy.service";

@Injectable()
export class AgendaFaturasPluggy {
  private readonly logger = new Logger(AgendaFaturasPluggy.name);

  constructor(private readonly faturas: FaturasPluggyService) {}

  @Cron("0 8,10,12,14,16,18 * * *", {
    name: "faturas-pluggy",
    timeZone: "America/Fortaleza",
    waitForCompletion: true,
  })
  async consultar(): Promise<void> {
    try {
      const r = await this.faturas.consultar();
      if (r.consultados || r.falhas) {
        this.logger.log(`Faturas Pluggy: ${r.consultados} cartões consultados, ${r.faturas} faturas, ${r.falhas} falhas`);
      }
    } catch {
      this.logger.error("Falha na consulta agendada de faturas da Pluggy");
    }
  }
}
