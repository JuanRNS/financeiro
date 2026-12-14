// Hosts aceitos pelo proxy (defesa contra DNS rebinding): compose (3100) e `next dev` (3000).
export const HOSTS_PADRAO = ["localhost:3100", "127.0.0.1:3100", "localhost:3000", "127.0.0.1:3000"];

/** `WEB_HOSTS_PERMITIDOS` (separados por vírgula) substitui a lista padrão quando definido e não vazio. */
export function hostsPermitidos(): Set<string> {
  const lista = (process.env.WEB_HOSTS_PERMITIDOS ?? "")
    .split(",")
    .map((host) => host.trim().toLowerCase())
    .filter((host) => host !== "");
  return new Set(lista.length > 0 ? lista : HOSTS_PADRAO);
}
