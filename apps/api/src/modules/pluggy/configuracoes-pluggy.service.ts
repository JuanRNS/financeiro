import { BadRequestException, Injectable } from "@nestjs/common";
import type { ConfiguracaoPluggy } from "@financeiro/shared";
import { z } from "zod";
import { usuarioAtualId } from "../../common/current-user";
import { PrismaService } from "../../common/prisma.service";
import { Relogio } from "../../common/relogio";
import { paraDataISO, paraDate } from "../transactions/datas";

const dataISO = z.iso.date();
const relogioDaAgenda = new Intl.DateTimeFormat("pt-BR", {
  timeZone: "America/Fortaleza",
  hour: "2-digit",
  minute: "2-digit",
  hourCycle: "h23",
});

export function horarioPluggy(agora: Date): string {
  return relogioDaAgenda.format(agora);
}

export async function lerConfiguracaoPluggy(prisma: PrismaService, userId: string): Promise<ConfiguracaoPluggy> {
  const salva = await prisma.pluggyConfiguracao.findUnique({ where: { userId } });
  if (salva) {
    return {
      inicioHistorico: salva.inicioHistorico ? paraDataISO(salva.inicioHistorico) : null,
      horariosMovimentos: salva.horariosMovimentos,
      horariosFaturas: salva.horariosFaturas,
    };
  }
  return {
    inicioHistorico: dataISO.safeParse(process.env.PLUGGY_MOVIMENTOS_DESDE).data ?? null,
    horariosMovimentos: ["08:15", "12:15", "16:15", "20:15"],
    horariosFaturas: ["08:00", "10:00", "12:00", "14:00", "16:00", "18:00"],
  };
}

@Injectable()
export class ConfiguracoesPluggyService {
  constructor(private readonly prisma: PrismaService, private readonly relogio: Relogio) {}

  async obter(): Promise<ConfiguracaoPluggy> {
    return lerConfiguracaoPluggy(this.prisma, await usuarioAtualId(this.prisma));
  }

  async atualizar(configuracao: ConfiguracaoPluggy): Promise<ConfiguracaoPluggy> {
    if (configuracao.inicioHistorico && configuracao.inicioHistorico > this.relogio.hoje()) {
      throw new BadRequestException("a data inicial não pode ser futura");
    }
    const userId = await usuarioAtualId(this.prisma);
    const horariosMovimentos = [...configuracao.horariosMovimentos].sort();
    const horariosFaturas = [...configuracao.horariosFaturas].sort();
    const dados = {
      inicioHistorico: configuracao.inicioHistorico ? paraDate(configuracao.inicioHistorico) : null,
      horariosMovimentos,
      horariosFaturas,
    };
    await this.prisma.pluggyConfiguracao.upsert({ where: { userId }, create: { userId, ...dados }, update: dados });
    return { inicioHistorico: configuracao.inicioHistorico, horariosMovimentos, horariosFaturas };
  }
}
