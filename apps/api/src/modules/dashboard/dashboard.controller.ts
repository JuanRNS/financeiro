import { Controller, Get, Query } from "@nestjs/common";
import { mesDe } from "@financeiro/shared";
import type { PainelMes } from "@financeiro/shared";
import { z } from "zod";
import { Relogio } from "../../common/relogio";
import { ZodPipe } from "../../common/zod.pipe";
import { DashboardService } from "./dashboard.service";

const mesSchema = z
  .string()
  .regex(/^\d{4}-(0[1-9]|1[0-2])$/, "mês inválido, use AAAA-MM")
  .optional();

@Controller("dashboard")
export class DashboardController {
  constructor(
    private readonly painel: DashboardService,
    private readonly relogio: Relogio,
  ) {}

  @Get()
  obter(@Query("mes", new ZodPipe(mesSchema)) mes: string | undefined): Promise<PainelMes> {
    return this.painel.painel(mes ?? mesDe(this.relogio.hoje()));
  }
}
