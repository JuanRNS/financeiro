import { Controller, Get, ServiceUnavailableException } from "@nestjs/common";
import { PrismaService } from "../../common/prisma.service";
import { Publico } from "../../common/publico";

@Controller("health")
export class HealthController {
  constructor(private readonly prisma: PrismaService) {}

  /** Sem chave: o healthcheck do compose prova que a API responde e alcança o banco, sem revelar o motivo da falha. */
  @Get()
  @Publico()
  async verificar(): Promise<{ ok: true }> {
    try {
      await this.prisma.$queryRaw`SELECT 1`;
    } catch {
      throw new ServiceUnavailableException("banco de dados indisponível");
    }
    return { ok: true };
  }
}
