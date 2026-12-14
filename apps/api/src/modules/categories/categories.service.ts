import { ConflictException, Injectable, NotFoundException } from "@nestjs/common";
import type { CategoriaAtualizar, CategoriaCriar } from "@financeiro/shared";
import { usuarioAtualId } from "../../common/current-user";
import { PrismaService } from "../../common/prisma.service";
import type { Category } from "../../generated/prisma/client";

export type CategoriaResposta = Pick<Category, "id" | "nome" | "tipo" | "cor" | "icone">;

const CAMPOS = { id: true, nome: true, tipo: true, cor: true, icone: true } as const;
// Mesmo visual da categoria "Outros" do seed.
const COR_PADRAO = "#6b7280";
const ICONE_PADRAO = "ellipsis";

@Injectable()
export class CategoriesService {
  constructor(private readonly prisma: PrismaService) {}

  async listar(): Promise<CategoriaResposta[]> {
    const userId = await usuarioAtualId(this.prisma);
    return this.prisma.category.findMany({ where: { userId }, select: CAMPOS, orderBy: [{ tipo: "asc" }, { nome: "asc" }] });
  }

  async criar(dados: CategoriaCriar): Promise<CategoriaResposta> {
    const userId = await usuarioAtualId(this.prisma);
    return this.prisma.category.create({
      data: { userId, nome: dados.nome, tipo: dados.tipo, cor: dados.cor ?? COR_PADRAO, icone: dados.icone ?? ICONE_PADRAO },
      select: CAMPOS,
    });
  }

  async atualizar(id: string, dados: CategoriaAtualizar): Promise<CategoriaResposta> {
    const atual = await this.garantirExistente(id);
    if (dados.tipo !== undefined && dados.tipo !== atual.tipo && (await this.emUso(id))) {
      throw new ConflictException("Categoria em uso não pode mudar de tipo");
    }
    return this.prisma.category.update({
      where: { id },
      data: {
        ...(dados.nome !== undefined && { nome: dados.nome }),
        ...(dados.tipo !== undefined && { tipo: dados.tipo }),
        ...(dados.cor !== undefined && { cor: dados.cor }),
        ...(dados.icone !== undefined && { icone: dados.icone }),
      },
      select: CAMPOS,
    });
  }

  async remover(id: string): Promise<void> {
    await this.garantirExistente(id);
    if (await this.emUso(id)) throw new ConflictException("categoria em uso por lançamentos, parcelamentos ou recorrências");
    await this.prisma.category.delete({ where: { id } });
  }

  private async emUso(id: string): Promise<boolean> {
    const where = { categoryId: id };
    const usos = await Promise.all([
      this.prisma.transaction.count({ where }),
      this.prisma.installmentPurchase.count({ where }),
      this.prisma.recurrence.count({ where }),
    ]);
    return usos.some((total) => total > 0);
  }

  private async garantirExistente(id: string): Promise<Pick<Category, "tipo">> {
    const userId = await usuarioAtualId(this.prisma);
    const categoria = await this.prisma.category.findFirst({ where: { id, userId }, select: { tipo: true } });
    if (!categoria) throw new NotFoundException("categoria não encontrada");
    return categoria;
  }
}
