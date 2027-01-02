import "reflect-metadata";
import { expect, mock, setSystemTime, test } from "bun:test";
import type { ConfiguracoesPluggyService } from "./configuracoes-pluggy.service";
import { AgendaFaturasPluggy } from "./agenda-faturas-pluggy";
import type { FaturasPluggyService } from "./faturas-pluggy.service";

test("agenda de faturas usa o horário salvo em Fortaleza e respeita a pausa", async () => {
  let horariosFaturas = ["08:00"];
  const consultar = mock(async () => ({ consultados: 0, faturas: 0, falhas: 0 }));
  const agenda = new AgendaFaturasPluggy(
    { consultar } as unknown as FaturasPluggyService,
    { obter: async () => ({ horariosFaturas }) } as unknown as ConfiguracoesPluggyService,
  );
  try {
    setSystemTime(new Date("2026-12-20T11:15:00Z"));
    await agenda.consultar();
    expect(consultar).not.toHaveBeenCalled();

    horariosFaturas = ["08:15"];
    await agenda.consultar();
    expect(consultar).toHaveBeenCalledTimes(1);

    horariosFaturas = [];
    await agenda.consultar();
    expect(consultar).toHaveBeenCalledTimes(1);
  } finally {
    setSystemTime();
  }
});
