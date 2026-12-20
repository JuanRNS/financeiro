export function acessoOpcional() {
  return {
    cadastroAtivo: process.env.WEB_CADASTRO_INICIAL_ATIVO === "true",
    googleAtivo: process.env.WEB_LOGIN_GOOGLE_ATIVO === "true",
  };
}
