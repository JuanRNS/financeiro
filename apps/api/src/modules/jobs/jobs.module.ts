import { Module } from "@nestjs/common";
import { RecurrencesModule } from "../recurrences/recurrences.module";
import { DailyJob } from "./daily-job";

@Module({
  imports: [RecurrencesModule],
  providers: [DailyJob],
  exports: [DailyJob],
})
export class JobsModule {}
