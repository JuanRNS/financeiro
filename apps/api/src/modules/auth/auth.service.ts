import { createCipheriv, createDecipheriv, createHash, createHmac, randomBytes, timingSafeEqual } from "node:crypto";
import { ConflictException, HttpException, Injectable, NotFoundException, UnauthorizedException } from "@nestjs/common";
import bcrypt from "bcryptjs";
import * as OTPAuth from "otpauth";
import { PrismaService } from "../../common/prisma.service";
import { configuracaoGoogle, lerDesafioGoogle, verificarCredencialGoogle } from "./login-google";

type Etapa = "pendente" | "configuracao" | "autenticado";
export type Sessao = { userId: string; etapa: Etapa; exp: number; versao: number; segredo?: string };

export const COOKIE_SESSAO = "financeiro_sessao";
const DURACAO_PENDENTE = 10 * 60;
const DURACAO_SESSAO = 12 * 60 * 60;

function chave(): string {
  const valor = process.env.SESSION_SECRET;
  if (!valor || valor.length < 32) throw new Error("SESSION_SECRET deve ter ao menos 32 caracteres");
  return valor;
}

function assinatura(dados: string): Buffer {
  return createHmac("sha256", chave()).update(dados).digest();
}

function chaveTotp(): Buffer {
  return createHash("sha256").update(`totp:${chave()}`).digest();
}

function protegerTotp(segredo: string): string {
  const iv = randomBytes(12);
  const cifra = createCipheriv("aes-256-gcm", chaveTotp(), iv);
  const dados = Buffer.concat([cifra.update(segredo, "utf8"), cifra.final()]);
  return `v1:${iv.toString("base64url")}:${cifra.getAuthTag().toString("base64url")}:${dados.toString("base64url")}`;
}

function abrirTotp(valor: string): string {
  const [versao, iv, tag, dados] = valor.split(":");
  if (versao !== "v1" || !iv || !tag || !dados) throw new UnauthorizedException("MFA indisponível");
  const cifra = createDecipheriv("aes-256-gcm", chaveTotp(), Buffer.from(iv, "base64url"));
  cifra.setAuthTag(Buffer.from(tag, "base64url"));
  try {
    return Buffer.concat([cifra.update(Buffer.from(dados, "base64url")), cifra.final()]).toString("utf8");
  } catch {
    throw new UnauthorizedException("MFA indisponível");
  }
}

export function sessaoAssinada(sessao: Sessao): string {
  const dados = Buffer.from(JSON.stringify(sessao)).toString("base64url");
  return `${dados}.${assinatura(dados).toString("base64url")}`;
}

export function lerSessao(token: string | undefined): Sessao | null {
  if (!token) return null;
  const [dados, mac, extra] = token.split(".");
  if (!dados || !mac || extra) return null;
  const recebida = Buffer.from(mac, "base64url");
  const esperada = assinatura(dados);
  if (recebida.length !== esperada.length || !timingSafeEqual(recebida, esperada)) return null;
  try {
    const valor: unknown = JSON.parse(Buffer.from(dados, "base64url").toString("utf8"));
    if (typeof valor !== "object" || valor === null) return null;
    const s = valor as Partial<Sessao>;
    if (typeof s.userId !== "string" || !["pendente", "configuracao", "autenticado"].includes(s.etapa ?? "") || typeof s.exp !== "number" || s.exp <= Date.now() || !Number.isInteger(s.versao)) return null;
    return s as Sessao;
  } catch {
    return null;
  }
}

export function cookieDaSessao(token: string, seguro: boolean, duracao = DURACAO_SESSAO): string {
  return `${COOKIE_SESSAO}=${token}; HttpOnly; SameSite=Strict; Path=/api; Max-Age=${duracao}${seguro ? "; Secure" : ""}`;
}

export function limparCookie(seguro: boolean): string {
  return cookieDaSessao("", seguro, 0);
}

@Injectable()
export class AuthService {
  private readonly tentativas = new Map<string, { quantidade: number; ate: number }>();
  constructor(private readonly prisma: PrismaService) {}

  private limitar(chave: string): void {
    const atual = this.tentativas.get(chave);
    if (atual && atual.ate > Date.now() && atual.quantidade >= 5) throw new HttpException("muitas tentativas; tente novamente em 15 minutos", 429);
    if (!atual || atual.ate <= Date.now()) this.tentativas.set(chave, { quantidade: 0, ate: Date.now() + 15 * 60_000 });
  }

  private falhou(chave: string): void {
    const atual = this.tentativas.get(chave);
    if (atual) atual.quantidade++;
  }

  async bootstrap(nome: string, email: string, senha: string, token: string | undefined): Promise<void> {
    const esperado = process.env.BOOTSTRAP_TOKEN;
    if (!esperado || !token || Buffer.byteLength(token) !== Buffer.byteLength(esperado) || !timingSafeEqual(Buffer.from(token), Buffer.from(esperado))) {
      throw new NotFoundException("rota não encontrada");
    }
    // A trava serializa chamadas concorrentes; a condição só é verdadeira antes da primeira senha.
    await this.prisma.$transaction(async (tx) => {
      await tx.$executeRaw`SELECT pg_advisory_xact_lock(83921041)`;
      const usuarios = await tx.user.findMany({ select: { id: true, passwordHash: true } });
      if (usuarios.some((u) => u.passwordHash) || usuarios.length > 1) throw new NotFoundException("rota não encontrada");
      const passwordHash = await bcrypt.hash(senha, 12);
      if (usuarios[0]) await tx.user.update({ where: { id: usuarios[0].id }, data: { nome, email, passwordHash } });
      else await tx.user.create({ data: { nome, email, passwordHash } });
    });
  }

  async login(email: string, senha: string): Promise<{ etapa: "configuracao" | "verificacao"; token: string }> {
    const chave = `login:${email}`;
    this.limitar(chave);
    const usuario = await this.prisma.user.findUnique({ where: { email } });
    // O mesmo custo para email inexistente evita uma diferença de tempo óbvia.
    const hash = usuario?.passwordHash ?? "$2b$12$C6UzMDM.H6dfI/f/IKcEeOa3hOqN6P4XhT4uXQYfM5J3tG6rSvlXK";
    if (!(await bcrypt.compare(senha, hash)) || !usuario?.passwordHash) {
      this.falhou(chave);
      throw new UnauthorizedException("usuário ou senha inválidos");
    }
    this.tentativas.delete(chave);
    const etapa = usuario.totpSecret ? "verificacao" : "configuracao";
    return { etapa, token: sessaoAssinada({ userId: usuario.id, etapa: "pendente", versao: usuario.sessionVersion, exp: Date.now() + DURACAO_PENDENTE * 1000 }) };
  }

  async entrarComGoogle(credencial: string, desafio: string | undefined): Promise<string> {
    const config = configuracaoGoogle();
    if (!config) throw new NotFoundException("Acesso com Google indisponível");
    if (!desafio) throw new UnauthorizedException("Tente novamente com o Google");
    try {
      const nonce = await lerDesafioGoogle(desafio);
      await verificarCredencialGoogle(credencial, config, nonce);
    } catch {
      throw new UnauthorizedException("Não foi possível entrar com essa conta Google");
    }

    const dono = await this.prisma.user.findFirst({
      orderBy: { createdAt: "asc" },
      select: { id: true, passwordHash: true, totpSecret: true, sessionVersion: true },
    });
    if (!dono?.passwordHash || !dono.totpSecret) {
      throw new UnauthorizedException("Entre com e-mail e senha para configurar o autenticador primeiro");
    }

    return sessaoAssinada({
      userId: dono.id,
      etapa: "pendente",
      versao: dono.sessionVersion,
      exp: Date.now() + DURACAO_PENDENTE * 1000,
    });
  }

  async iniciarTotp(sessao: Sessao): Promise<{ uri: string; segredo: string; token: string }> {
    if (sessao.etapa !== "pendente" && sessao.etapa !== "configuracao") throw new UnauthorizedException("faça login novamente");
    const usuario = await this.prisma.user.findUnique({ where: { id: sessao.userId } });
    if (!usuario || usuario.totpSecret || usuario.sessionVersion !== sessao.versao) throw new ConflictException("MFA já configurado ou sessão expirada");
    const segredo = new OTPAuth.Secret({ size: 20 }).base32;
    const totp = this.totp(segredo, usuario.email ?? usuario.nome);
    return { uri: totp.toString(), segredo, token: sessaoAssinada({ userId: usuario.id, etapa: "configuracao", versao: sessao.versao, segredo, exp: Date.now() + DURACAO_PENDENTE * 1000 }) };
  }

  async confirmarTotp(sessao: Sessao, codigo: string): Promise<string> {
    if (sessao.etapa !== "configuracao" || !sessao.segredo) throw new UnauthorizedException("inicie a configuração do MFA");
    const contador = this.codigoLimitado(sessao, sessao.segredo, codigo);
    const atualizado = await this.prisma.user.updateMany({ where: { id: sessao.userId, totpSecret: null, sessionVersion: sessao.versao }, data: { totpSecret: protegerTotp(sessao.segredo), lastTotpCounter: contador } });
    if (atualizado.count !== 1) throw new ConflictException("MFA já configurado");
    this.tentativas.delete(`totp:${sessao.userId}`);
    return this.tokenCompleto(sessao.userId, sessao.versao);
  }

  async verificarTotp(sessao: Sessao, codigo: string): Promise<string> {
    if (sessao.etapa !== "pendente") throw new UnauthorizedException("faça login novamente");
    const usuario = await this.prisma.user.findUnique({ where: { id: sessao.userId } });
    if (!usuario?.totpSecret || usuario.sessionVersion !== sessao.versao) throw new UnauthorizedException("MFA não configurado ou sessão expirada");
    const contador = this.codigoLimitado(sessao, abrirTotp(usuario.totpSecret), codigo);
    const atualizado = await this.prisma.user.updateMany({ where: { id: usuario.id, lastTotpCounter: { lt: contador } }, data: { lastTotpCounter: contador } });
    if (!atualizado.count) {
      this.falhou(`totp:${sessao.userId}`);
      throw new UnauthorizedException("código já utilizado");
    }
    this.tentativas.delete(`totp:${sessao.userId}`);
    return this.tokenCompleto(usuario.id, sessao.versao);
  }

  async usuario(sessao: Sessao): Promise<{ nome: string; email: string | null }> {
    if (sessao.etapa !== "autenticado") throw new UnauthorizedException("MFA pendente");
    const usuario = await this.prisma.user.findUnique({ where: { id: sessao.userId }, select: { nome: true, email: true, totpSecret: true, sessionVersion: true } });
    if (!usuario?.totpSecret || usuario.sessionVersion !== sessao.versao) throw new UnauthorizedException("sessão inválida");
    return { nome: usuario.nome, email: usuario.email };
  }

  async logout(sessao: Sessao | null): Promise<void> {
    if (sessao?.etapa === "autenticado") {
      await this.prisma.user.updateMany({ where: { id: sessao.userId, sessionVersion: sessao.versao }, data: { sessionVersion: { increment: 1 } } });
    }
  }

  private verificarCodigo(segredo: string, codigo: string): number {
    const delta = this.totp(segredo).validate({ token: codigo, window: 1 });
    if (delta === null) throw new UnauthorizedException("código inválido");
    return Math.floor(Date.now() / 30_000) + delta;
  }

  private codigoLimitado(sessao: Sessao, segredo: string, codigo: string): number {
    const chave = `totp:${sessao.userId}`;
    this.limitar(chave);
    try {
      const contador = this.verificarCodigo(segredo, codigo);
      return contador;
    } catch (erro) {
      this.falhou(chave);
      throw erro;
    }
  }

  private totp(segredo: string, label = "Financeiro"): OTPAuth.TOTP {
    return new OTPAuth.TOTP({ issuer: "Financeiro", label, algorithm: "SHA1", digits: 6, period: 30, secret: OTPAuth.Secret.fromBase32(segredo) });
  }

  private tokenCompleto(userId: string, versao: number): string {
    return sessaoAssinada({ userId, etapa: "autenticado", versao, exp: Date.now() + DURACAO_SESSAO * 1000 });
  }
}
