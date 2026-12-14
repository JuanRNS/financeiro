import type { INestApplication } from "@nestjs/common";

export const PREFIXO_API = "api";

/** Configuração compartilhada entre o main.ts e os testes e2e. */
export function configurarApp(app: INestApplication): void {
  app.setGlobalPrefix(PREFIXO_API);
}
