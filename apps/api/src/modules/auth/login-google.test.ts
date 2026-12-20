import { afterEach, beforeEach, expect, test } from "bun:test";
import { createLocalJWKSet, exportJWK, generateKeyPair, SignJWT } from "jose";
import type { JWTPayload } from "jose";
import { lerDesafioGoogle, novoDesafioGoogle, verificarCredencialGoogle } from "./login-google";

const anterior = process.env.SESSION_SECRET;
const dono = { clientId: "financeiro-test.apps.googleusercontent.com", subject: "subject-sintetico" };
const emissor = "https://accounts.google.com";
const nonce = "desafio-sintetico";
const par = await generateKeyPair("RS256");
const resolver = createLocalJWKSet({ keys: [await exportJWK(par.publicKey)] });

beforeEach(() => {
  process.env.SESSION_SECRET = "segredo-sintetico-apenas-para-testes";
});

afterEach(() => {
  if (anterior === undefined) delete process.env.SESSION_SECRET;
  else process.env.SESSION_SECRET = anterior;
});

function credencial(alteracoes: JWTPayload = {}) {
  const agora = Math.floor(Date.now() / 1000);
  return new SignJWT({
    iss: emissor,
    aud: dono.clientId,
    sub: dono.subject,
    nonce,
    email_verified: true,
    iat: agora,
    exp: agora + 600,
    ...alteracoes,
  })
    .setProtectedHeader({ alg: "RS256" })
    .sign(par.privateKey);
}

test("o nonce do navegador é associado ao desafio autenticado do cookie", async () => {
  const desafio = await novoDesafioGoogle();
  const outro = await novoDesafioGoogle();
  expect(desafio.nonce).not.toBe(outro.nonce);
  expect(await lerDesafioGoogle(desafio.token)).toBe(desafio.nonce);
  await expect(lerDesafioGoogle(`${desafio.token}.invalido`)).rejects.toThrow();
});

test("aceita a credencial verificada da conta autorizada e do desafio atual", async () => {
  await expect(verificarCredencialGoogle(await credencial(), dono, nonce, resolver)).resolves.toBeUndefined();
});

test("recusa credenciais de outro emissor, cliente, conta, nonce ou validade", async () => {
  const casos: JWTPayload[] = [
    { iss: "https://example.test" },
    { aud: "outro-cliente" },
    { sub: "outra-conta" },
    { nonce: "outro-desafio" },
    { exp: Math.floor(Date.now() / 1000) - 60 },
    { azp: "outro-cliente" },
    { email_verified: false },
  ];
  for (const dados of casos) {
    const token = await credencial(dados);
    await expect(verificarCredencialGoogle(token, dono, nonce, resolver)).rejects.toThrow();
  }
});

test("recusa assinatura emitida por uma chave diferente das chaves confiáveis", async () => {
  const chavesDiferentes = await generateKeyPair("RS256");
  const resolverDiferente = createLocalJWKSet({ keys: [await exportJWK(chavesDiferentes.publicKey)] });
  await expect(verificarCredencialGoogle(await credencial(), dono, nonce, resolverDiferente)).rejects.toThrow();
});
