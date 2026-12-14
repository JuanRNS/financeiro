/** Haiku mais recente: rápido e barato para extrair um lançamento de uma frase. */
export const MODELO_CLAUDE = "claude-haiku-5-5";
export const MAX_TOKENS_INTERPRETACAO = 512;
export const NOME_DA_TOOL = "registrar_lancamento";
/** O bot responde em uma conversa: melhor falhar rápido do que segurar a mensagem por minutos. */
export const TIMEOUT_CLAUDE_MS = 30_000;
export const TENTATIVAS_EXTRAS_CLAUDE = 1;

/** Provedor escolhido por `IA_PROVEDOR`; vazio mantém o Claude. */
export const PROVEDORES_DE_IA = ["anthropic", "ollama", "gemini"] as const;
export const PROVEDOR_DE_IA_PADRAO = "anthropic";
/** De dentro do container, o Docker Desktop resolve o host Windows por este nome. */
export const OLLAMA_URL_PADRAO = "http://host.docker.internal:11434";
export const OLLAMA_MODELO_PADRAO = "qwen3:8b";
/** Modelo de 8B em CPU leva ~30 s por mensagem; 90 s cobre a primeira carga do modelo na memória. */
export const TIMEOUT_OLLAMA_MS = 90_000;
export const GEMINI_URL = "https://generativelanguage.googleapis.com/v1beta/models";
/** Flash-Lite mais recente com saída estruturada (conferido na lista de modelos da API em 2026-10-18). */
export const GEMINI_MODELO_PADRAO = "gemini-3.5-flash-lite";
export const TIMEOUT_GEMINI_MS = 30_000;
/** O Telegram apaga o "digitando..." depois de ~5 s: renova antes disso. */
export const INTERVALO_DIGITANDO_MS = 4_000;

/** Texto enviado enquanto há um rascunho `aguardando` mais novo que isto refina esse rascunho. */
export const JANELA_DE_REFINO_MS = 15 * 60 * 1000;

export const TEXTOS = {
  naoEntendi: "Não entendi. Pode reformular? Ex.: 'mercado 120 no Nubank'",
  semMidia: "Ainda não consigo ler fotos ou áudios nesta versão.",
  interpretacaoIndisponivel: "Interpretação indisponível: configure a chave da IA escolhida em IA_PROVEDOR (ANTHROPIC_API_KEY ou GEMINI_API_KEY).",
  iaForaDoAr: "A IA não respondeu. Verifique a chave, a cota ou o crédito do provedor e a conexão com ele, e tente de novo.",
  erroInterno: "Algo deu errado ao processar a mensagem. Tente de novo em instantes.",
  naoConsegui: "Não consegui registrar agora. Tente de novo.",
  jaTratado: "Este rascunho já foi tratado.",
  rascunhoNaoEncontrado: "Não encontrei este rascunho.",
  meDigaOQueCorrigir: "Me diga o que corrigir.",
  cancelado: "Rascunho cancelado.",
  nadaParaDesfazer: "Nada para desfazer.",
  transferenciaNaoSuportada: "Transferências ainda não são registradas pelo bot. Use a web para isso.",
  nenhumaFatura: "Nenhuma fatura a pagar.",
  nenhumaRecorrencia: "Nenhuma recorrência ativa.",
  ajuda: [
    "Mande um lançamento em texto, por exemplo:",
    "• mercado 120 no Nubank",
    "• celular 1200 em 10x no Nubank, já paguei 5",
    "• Netflix 55,90 todo mês no Nubank",
    "",
    "Comandos:",
    "/resumo — totais do mês atual",
    "/fatura — faturas a pagar",
    "/recorrentes — recorrências ativas",
    "/desfazer — desfaz o último lançamento confirmado pelo bot",
  ].join("\n"),
} as const;

export const ROTULOS_DOS_BOTOES = { confirmar: "Confirmar", editar: "Editar", cancelar: "Cancelar" } as const;
