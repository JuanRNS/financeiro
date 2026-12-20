export const CHAVE_PREFERENCIAS = "financeiro.preferencias.v1";
export const TEMAS = ["dark", "light", "system"] as const;
export const DESTAQUES = ["sky", "peach", "lime"] as const;
export const PADRAO = { tema: TEMAS[0], accent: DESTAQUES[0], ocultar: false };
export const CONSULTA_TEMA_CLARO = "(prefers-color-scheme: light)";

export const iniciarAparencia = `
  (() => {
    let dados;
    try { dados = JSON.parse(localStorage.getItem(${JSON.stringify(CHAVE_PREFERENCIAS)}) || "{}"); }
    catch { dados = {}; }
    const tema = ${JSON.stringify(TEMAS)}.includes(dados?.tema) ? dados.tema : ${JSON.stringify(PADRAO.tema)};
    const accent = ${JSON.stringify(DESTAQUES)}.includes(dados?.accent) ? dados.accent : ${JSON.stringify(PADRAO.accent)};
    document.documentElement.dataset.theme = tema === "system"
      ? (matchMedia(${JSON.stringify(CONSULTA_TEMA_CLARO)}).matches ? "light" : "dark")
      : tema;
    document.documentElement.dataset.accent = accent;
  })();
`;
