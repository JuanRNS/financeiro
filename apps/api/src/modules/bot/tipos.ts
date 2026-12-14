import type Anthropic from "@anthropic-ai/sdk";
import type { DataISO, InterpretacaoBot } from "@financeiro/shared";

/** Resposta do bot, independente do Telegram: o adaptador transforma `botoes` em teclado inline. */
export interface Resposta {
  texto: string;
  botoes?: { rotulo: string; dados: string }[];
}

/** Ações dos botões do resumo; viajam no callback data como `<acao>:<id do BotMessage>`. */
export const ACOES = { confirmar: "c", editar: "e", cancelar: "x" } as const;
export type Acao = (typeof ACOES)[keyof typeof ACOES];

/** Porta do handler usada pelo adaptador do Telegram; `chatId` separa rascunhos e /desfazer de cada pessoa. */
export interface PortaDoBot {
  processarTexto(chatId: string, texto: string): Promise<Resposta>;
  processarBotao(chatId: string, acao: Acao, botMessageId: string): Promise<Resposta>;
  processarComando(chatId: string, comando: string): Promise<Resposta>;
}

/** Contexto que o interpretador recebe: nomes cadastrados (com o tipo) e a data de hoje em São Paulo. */
export interface ContextoInterpretacao {
  contas: string[];
  categorias: string[];
  hoje: DataISO;
  rascunhoAnterior?: InterpretacaoBot;
}

/** Bloco de conteúdo mínimo que o interpretador lê da resposta do Claude. */
export interface BlocoDeConteudo {
  type: string;
  name?: string;
  input?: unknown;
}

/** Parte do cliente da Anthropic usada pelo bot; os testes injetam um dublê. */
export interface ClienteClaude {
  messages: { create(params: Anthropic.MessageCreateParamsNonStreaming): Promise<{ content: readonly BlocoDeConteudo[] }> };
}

/** Token do provider do cliente; `null` quando a ANTHROPIC_API_KEY não está configurada. */
export const CLIENTE_CLAUDE = Symbol("CLIENTE_CLAUDE");

/** Relógio de instantes do bot (janela de refino e datas dos rascunhos); os testes injetam um fixo. */
export type Agora = () => Date;
export const AGORA = Symbol("AGORA");

/** O que o Confirmar criou, guardado no `json_interpretado` para o /desfazer. */
export type Resultado = {
  tipo: "transacao" | "parcelamento" | "recorrencia";
  id: string;
};
