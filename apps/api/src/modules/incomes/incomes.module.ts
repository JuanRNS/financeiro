import { Module } from "@nestjs/common";
import { RelogioModule } from "../../common/relogio.module";
import { IncomesController } from "./incomes.controller";
import { IncomesService } from "./incomes.service";

@Module({
  imports: [RelogioModule],
  controllers: [IncomesController],
  providers: [IncomesService],
  exports: [IncomesService],
})
export class IncomesModule {}
