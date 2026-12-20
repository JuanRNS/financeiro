import { randomBytes } from "node:crypto";
import { createRemoteJWKSet, jwtVerify, SignJWT } from "jose";
import type { JWTVerifyGetKey } from "jose";

const chavesGoogle = createRemoteJWKSet(new URL("https://www.googleapis.com/oauth2/v3/certs"));
const EMISSOR_DO_DESAFIO = "financeiro";
const DESTINATARIO_DO_DESAFIO = "financeiro:login-google";
export const DURACAO_DESAFIO_GOOGLE = 600;
export const COOKIE_DESAFIO_GOOGLE = "financeiro_google";

export function configuracaoGoogle() {
  const clientId = process.env.GOOGLE_CLIENT_ID?.trim();
  const subject = process.env.GOOGLE_OWNER_SUB?.trim();
  return clientId && subject ? { clientId, subject } : null;
}

function chaveDoDesafio(): Uint8Array {
  const segredo = process.env.SESSION_SECRET;
  if (!segredo || segredo.length < 32) throw new Error("SESSION_SECRET deve ter ao menos 32 caracteres");
  return new TextEncoder().encode(segredo);
}

export async function novoDesafioGoogle() {
  const nonce = randomBytes(32).toString("base64url");
  const token = await new SignJWT({ nonce })
    .setProtectedHeader({ alg: "HS256", typ: "JWT" })
    .setIssuer(EMISSOR_DO_DESAFIO)
    .setAudience(DESTINATARIO_DO_DESAFIO)
    .setIssuedAt()
    .setExpirationTime(`${DURACAO_DESAFIO_GOOGLE}s`)
    .sign(chaveDoDesafio());
  return { nonce, token };
}

export async function lerDesafioGoogle(token: string): Promise<string> {
  const { payload } = await jwtVerify(token, chaveDoDesafio(), {
    algorithms: ["HS256"],
    issuer: EMISSOR_DO_DESAFIO,
    audience: DESTINATARIO_DO_DESAFIO,
    requiredClaims: ["exp", "nonce"],
  });
  if (typeof payload.nonce !== "string") throw new Error("Desafio inválido");
  return payload.nonce;
}

export function cookieDesafioGoogle(token: string, seguro: boolean, duracao = DURACAO_DESAFIO_GOOGLE): string {
  return `${COOKIE_DESAFIO_GOOGLE}=${token}; HttpOnly; SameSite=Strict; Path=/api/auth/google; Max-Age=${duracao}${seguro ? "; Secure" : ""}`;
}

export async function verificarCredencialGoogle(
  credencial: string,
  autorizada: { clientId: string; subject: string },
  nonce: string,
  resolver: JWTVerifyGetKey = chavesGoogle,
): Promise<void> {
  const { payload } = await jwtVerify(credencial, resolver, {
    algorithms: ["RS256"],
    issuer: ["https://accounts.google.com", "accounts.google.com"],
    audience: autorizada.clientId,
    subject: autorizada.subject,
    requiredClaims: ["exp", "iat", "nonce"],
    maxTokenAge: `${DURACAO_DESAFIO_GOOGLE}s`,
    clockTolerance: 5,
  });
  if (payload.nonce !== nonce || payload.email_verified !== true
      || (payload.azp !== undefined && payload.azp !== autorizada.clientId)) {
    throw new Error("Credencial Google inválida");
  }
}
