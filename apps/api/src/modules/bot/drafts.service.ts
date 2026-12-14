import { Inject, Injectable } from "@nestjs/common";
import { z } from "zod";
import { interpretacaoBotSchema } from "@financeiro/shared";
import type { InterpretacaoBot, StatusBotMessage } from "@financeiro/shared";
import { PrismaService } from "../../common/prisma.service";
import type { Prisma } from "../../generated/prisma/client";
import { JANELA_DE_REFINO_MS } from "./messages";
import { AGORA } from "./tipos";
import type { Agora } from "./tipos";

/**
 * Etapa do rascunho: `incompleto` (o bot perguntou um campo) e `editando` (o usuário apertou Editar) aceitam
 * refino pela próxima mensagem; `completo` mostra o resumo com botões e não é reescrito.
 */
const ETAPAS = ["incompleto", "editando", "completo"] as const;
export type Etapa = (typeof ETAPAS)[number];

/** Extras gravados no `json_interpretado` ao lado da interpretação, sem mudar o schema do banco. */
const extrasSchema = z.object({
  etapa: z.enum(ETAPAS).optional(),
  resultado: z.object({ tipo: z.enum(["transacao", "parcelamento", "recorrencia"]), id: z.string() }).optional(),
  desfeito: z.boolean().optional(),
  desfazerFalhou: z.boolean().optional(),
});
type Extras = z.infer<typeof extrasSchema>;

export interface Rascunho {
  id: string;
  status: StatusBotMessage;
  /** Texto de onde a interpretação veio; num refino, as mensagens acumuladas. */
  mensagem: string;
  interpretacao: InterpretacaoBot;
  extras: Extras;
}

type Linha = { id: string; status: StatusBotMessage; mensagemOriginal: string; jsonInterpretado: Prisma.JsonValue };

function lerLinha(linha: Linha): Rascunho | null {
  const interpretacao = interpretacaoBotSchema.safeParse(linha.jsonInterpretado);
  if (!interpretacao.success) return null;
  const extras = extrasSchema.safeParse(linha.jsonInterpretado);
  return { id: linha.id, status: linha.status, mensagem: linha.mensagemOriginal, interpretacao: interpretacao.data, extras: extras.success ? extras.data : {} };
}

const comoJson = (interpretacao: InterpretacaoBot, extras: Extras): Prisma.InputJsonObject => ({ ...interpretacao, ...extras });

const aceitaRefino = (etapa: Etapa | undefined): boolean => etapa === "incompleto" || etapa === "editando";

/**
 * Rascunhos do bot na tabela `bot_messages`; as transições de status são condicionais para resistir a cliques repetidos.
 * Cada chat só enxerga os próprios rascunhos; linhas antigas, sem chat, ficam só como histórico.
 */
@Injectable()
export class DraftsService {
  constructor(
    private readonly prisma: PrismaService,
    @Inject(AGORA) private readonly agora: Agora,
  ) {}

  /** Último rascunho `aguardando`, se ele aceita refino e foi tocado dentro da janela. */
  async emRefino(userId: string, chatId: string): Promise<Rascunho | null> {
    const linha = await this.prisma.botMessage.findFirst({ where: { userId, chatId, status: "aguardando" }, orderBy: { createdAt: "desc" } });
    if (!linha || linha.updatedAt.getTime() < this.agora().getTime() - JANELA_DE_REFINO_MS) return null;
    const rascunho = lerLinha(linha);
    return rascunho && aceitaRefino(rascunho.extras.etapa) ? rascunho : null;
  }

  /**
   * Cada interpretação vira uma linha nova e descarta os rascunhos `aguardando` anteriores: botões de um resumo
   * antigo respondem "já tratado" e o Confirmar grava exatamente o que o seu resumo mostrou.
   */
  async novo(userId: string, chatId: string, mensagem: string, interpretacao: InterpretacaoBot, etapa: Etapa): Promise<string> {
    const agora = this.agora();
    const [, criado] = await this.prisma.$transaction([
      this.prisma.botMessage.updateMany({ where: { userId, chatId, status: "aguardando" }, data: { status: "descartada", updatedAt: agora } }),
      this.prisma.botMessage.create({
        data: { userId, chatId, mensagemOriginal: mensagem, jsonInterpretado: comoJson(interpretacao, { etapa }), createdAt: agora, updatedAt: agora },
      }),
    ]);
    return criado.id;
  }

  async buscar(userId: string, chatId: string, id: string): Promise<Rascunho | null> {
    const linha = await this.prisma.botMessage.findFirst({ where: { id, userId, chatId } });
    return linha && lerLinha(linha);
  }

  /** Editar abre a janela de refino a partir de agora; devolve `false` se o rascunho já saiu de `aguardando`. */
  async marcarEditando(rascunho: Rascunho): Promise<boolean> {
    const { count } = await this.prisma.botMessage.updateMany({
      where: { id: rascunho.id, status: "aguardando" },
      data: { jsonInterpretado: comoJson(rascunho.interpretacao, { ...rascunho.extras, etapa: "editando" }), updatedAt: this.agora() },
    });
    return count === 1;
  }

  /** Passa o status de `de` para `para` só se ainda estiver em `de`; devolve se a transição aconteceu. */
  async transitar(id: string, de: StatusBotMessage, para: StatusBotMessage): Promise<boolean> {
    const { count } = await this.prisma.botMessage.updateMany({ where: { id, status: de }, data: { status: para, updatedAt: this.agora() } });
    return count === 1;
  }

  async registrarResultado(rascunho: Rascunho, resultado: NonNullable<Extras["resultado"]>): Promise<void> {
    await this.prisma.botMessage.update({
      where: { id: rascunho.id },
      data: { jsonInterpretado: comoJson(rascunho.interpretacao, { ...rascunho.extras, resultado }) },
    });
  }

  /**
   * Último rascunho confirmado que ainda pode ser desfeito. A ordem é a de criação: cada resumo é uma linha nova
   * e os anteriores são descartados, então ela coincide com a ordem de confirmação.
   * shortcut: filtra o JSON em memória sobre todas as confirmadas; com muito histórico, trocar por filtro `path` no banco.
   */
  async ultimoDesfazivel(userId: string, chatId: string): Promise<(Rascunho & { resultado: NonNullable<Extras["resultado"]> }) | null> {
    const linhas = await this.prisma.botMessage.findMany({ where: { userId, chatId, status: "confirmada" }, orderBy: { createdAt: "desc" } });
    for (const linha of linhas) {
      const rascunho = lerLinha(linha);
      const resultado = rascunho?.extras.resultado;
      if (rascunho && resultado && rascunho.extras.desfazerFalhou !== true) return { ...rascunho, resultado };
    }
    return null;
  }

  async marcarDesfeito(rascunho: Rascunho): Promise<void> {
    await this.prisma.botMessage.update({
      where: { id: rascunho.id },
      data: { status: "descartada", jsonInterpretado: comoJson(rascunho.interpretacao, { ...rascunho.extras, desfeito: true }) },
    });
  }

  /** O serviço recusou o cancelamento: o item sai da fila do /desfazer para não travar os anteriores. */
  async marcarDesfazerFalhou(rascunho: Rascunho): Promise<void> {
    await this.prisma.botMessage.update({
      where: { id: rascunho.id },
      data: { jsonInterpretado: comoJson(rascunho.interpretacao, { ...rascunho.extras, desfazerFalhou: true }) },
    });
  }
}
