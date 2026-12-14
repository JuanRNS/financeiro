interface ErroDeSchema {
  issues: { path: PropertyKey[]; message: string }[];
}

export type ErrosDeCampo = Record<string, string>;

// Na web todo id vem de uma seleção: a mensagem do schema vira uma instrução ao usuário.
const TRADUCOES: Record<string, string> = { "id obrigatório": "selecione uma opção" };

/** Primeira mensagem de cada campo, pelo caminho completo ("cartao.diaFechamento"). */
export function errosPorCampo(erro: ErroDeSchema): ErrosDeCampo {
  const erros: ErrosDeCampo = {};
  for (const problema of erro.issues) {
    const campo = problema.path.map(String).join(".") || "geral";
    erros[campo] ??= TRADUCOES[problema.message] ?? problema.message;
  }
  return erros;
}
