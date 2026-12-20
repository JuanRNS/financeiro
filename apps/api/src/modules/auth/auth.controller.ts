import { Body, Controller, Get, Headers, Post, Req, Res, UnauthorizedException } from "@nestjs/common";
import type { Request, Response } from "express";
import { z } from "zod";
import { ZodPipe } from "../../common/zod.pipe";
import { Publico } from "../../common/publico";
import { AuthService, COOKIE_SESSAO, cookieDaSessao, lerSessao, limparCookie } from "./auth.service";

import { COOKIE_DESAFIO_GOOGLE, configuracaoGoogle, cookieDesafioGoogle, novoDesafioGoogle } from "./login-google";

const credencialGoogle = z.object({ credential: z.string().min(1).max(8192) });
const credenciais = z.object({ email: z.email().trim().toLowerCase(), senha: z.string().min(1) });
const cadastro = z.object({ nome: z.string().trim().min(1).max(100), email: z.email().trim().toLowerCase(), senha: z.string().min(12).max(128) });
const codigoSchema = z.object({ codigo: z.string().regex(/^\d{6}$/) });

function sessao(req: Request) {
  const cookies = req.headers.cookie?.split(";").map((item) => item.trim()) ?? [];
  const token = cookies.find((item) => item.startsWith(`${COOKIE_SESSAO}=`))?.slice(COOKIE_SESSAO.length + 1);
  const valor = lerSessao(token);
  if (!valor) throw new UnauthorizedException("faça login novamente");
  return valor;
}

function seguro(req: Request): boolean {
  return req.secure || req.header("x-forwarded-proto") === "https";
}

@Controller("auth")
export class AuthController {
  constructor(private readonly auth: AuthService) {}

  @Post("bootstrap")
  @Publico()
  async bootstrap(@Body(new ZodPipe(cadastro)) body: z.infer<typeof cadastro>, @Headers("x-bootstrap-token") token: string | undefined): Promise<{ ok: true }> {
    await this.auth.bootstrap(body.nome, body.email, body.senha, token);
    return { ok: true };
  }

  @Post("login")
  @Publico()
  async login(@Body(new ZodPipe(credenciais)) body: z.infer<typeof credenciais>, @Req() req: Request, @Res({ passthrough: true }) res: Response) {
    const resultado = await this.auth.login(body.email, body.senha);
    res.setHeader("Set-Cookie", cookieDaSessao(resultado.token, seguro(req), 600));
    return { etapa: resultado.etapa };
  }

  @Post("google/preparar")
  @Publico()
  async prepararGoogle(@Req() req: Request, @Res({ passthrough: true }) res: Response) {
    const config = configuracaoGoogle();
    res.setHeader("Cache-Control", "no-store");
    if (!config) return { clientId: null };
    const { nonce, token } = await novoDesafioGoogle();
    res.setHeader("Set-Cookie", cookieDesafioGoogle(token, seguro(req)));
    return { clientId: config.clientId, nonce };
  }

  @Post("google")
  @Publico()
  async google(@Body(new ZodPipe(credencialGoogle)) body: z.infer<typeof credencialGoogle>, @Req() req: Request, @Res({ passthrough: true }) res: Response) {
    const desafio = req.headers.cookie?.split(";").map((item) => item.trim())
      .find((item) => item.startsWith(`${COOKIE_DESAFIO_GOOGLE}=`))?.slice(COOKIE_DESAFIO_GOOGLE.length + 1);
    const token = await this.auth.entrarComGoogle(body.credential, desafio);
    const cookieSeguro = seguro(req);
    res.setHeader("Cache-Control", "no-store");
    res.setHeader("Set-Cookie", [cookieDaSessao(token, cookieSeguro, 600), cookieDesafioGoogle("", cookieSeguro, 0)]);
    return { etapa: "verificacao" as const };
  }

  @Post("totp/iniciar")
  @Publico()
  async iniciar(@Req() req: Request, @Res({ passthrough: true }) res: Response) {
    const resultado = await this.auth.iniciarTotp(sessao(req));
    res.setHeader("Set-Cookie", cookieDaSessao(resultado.token, seguro(req), 600));
    return { uri: resultado.uri, segredo: resultado.segredo };
  }

  @Post("totp/confirmar")
  @Publico()
  async confirmar(@Body(new ZodPipe(codigoSchema)) body: z.infer<typeof codigoSchema>, @Req() req: Request, @Res({ passthrough: true }) res: Response) {
    const { codigo } = body;
    const token = await this.auth.confirmarTotp(sessao(req), codigo);
    res.setHeader("Set-Cookie", cookieDaSessao(token, seguro(req)));
    return { ok: true };
  }

  @Post("totp/verificar")
  @Publico()
  async verificar(@Body(new ZodPipe(codigoSchema)) body: z.infer<typeof codigoSchema>, @Req() req: Request, @Res({ passthrough: true }) res: Response) {
    const { codigo } = body;
    const token = await this.auth.verificarTotp(sessao(req), codigo);
    res.setHeader("Set-Cookie", cookieDaSessao(token, seguro(req)));
    return { ok: true };
  }

  @Get("me")
  async me(@Req() req: Request) {
    return this.auth.usuario(sessao(req));
  }

  @Post("logout")
  @Publico()
  async logout(@Req() req: Request, @Res({ passthrough: true }) res: Response) {
    await this.auth.logout(lerSessao(req.headers.cookie?.split(";").map((item) => item.trim()).find((item) => item.startsWith(`${COOKIE_SESSAO}=`))?.slice(COOKIE_SESSAO.length + 1)));
    res.setHeader("Set-Cookie", limparCookie(seguro(req)));
    return { ok: true };
  }
}
