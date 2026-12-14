import { Module } from "@nestjs/common";
import { ScheduleModule } from "@nestjs/schedule";
import { AgendaDoJob } from "./agenda";
import { JobsModule } from "./jobs.module";

/** Separado do `JobsModule` para que os testes usem o `DailyJob` sem agendamento nem execução na subida. */
@Module({
  imports: [ScheduleModule.forRoot(), JobsModule],
  providers: [AgendaDoJob],
})
export class AgendaModule {}
