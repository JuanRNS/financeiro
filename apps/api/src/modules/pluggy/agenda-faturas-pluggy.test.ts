import "reflect-metadata";
import { expect, test } from "bun:test";
import { ScheduleModule, SchedulerRegistry } from "@nestjs/schedule";
import { Test } from "@nestjs/testing";
import { AgendaFaturasPluggy } from "./agenda-faturas-pluggy";
import { FaturasPluggyService } from "./faturas-pluggy.service";

test("consulta da Pluggy fica agendada de duas em duas horas no horário de Fortaleza", async () => {
  const modulo = await Test.createTestingModule({
    imports: [ScheduleModule.forRoot()],
    providers: [
      AgendaFaturasPluggy,
      { provide: FaturasPluggyService, useValue: { consultar: async () => ({ consultados: 0, faturas: 0, falhas: 0 }) } },
    ],
  }).compile();
  try {
    await modulo.init();
    const job = modulo.get(SchedulerRegistry).getCronJob("faturas-pluggy");
    const proximas = job.nextDates(6);
    expect(proximas.every((data) => data.zoneName === "America/Fortaleza")).toBe(true);
    expect(proximas.map((data) => data.toFormat("HH:mm")).sort()).toEqual(["08:00", "10:00", "12:00", "14:00", "16:00", "18:00"]);
  } finally {
    await modulo.close();
  }
});
