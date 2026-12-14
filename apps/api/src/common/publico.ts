import { SetMetadata } from "@nestjs/common";

export const ROTA_PUBLICA = "rotaPublica";

/** Libera a rota do `ApiKeyGuard`. Só para o que não expõe dados (ex.: healthcheck). */
export const Publico = (): MethodDecorator => SetMetadata(ROTA_PUBLICA, true);
