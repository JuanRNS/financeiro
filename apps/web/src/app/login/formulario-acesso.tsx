"use client";

import { ArrowLeftIcon, CreditCardIcon, LayoutDashboardIcon, Repeat2Icon } from "lucide-react";
import { useRouter } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import type { FormEvent } from "react";
import QRCode from "qrcode";
import { Marca } from "@/components/layout/marca";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { api, ErroApi, mensagemDeErro } from "@/lib/api";
import { BotaoGoogle } from "./botao-google";

type Etapa = "senha" | "cadastro" | "configuracao" | "verificacao";

const RECURSOS = [
  { Icone: LayoutDashboardIcon, titulo: "Receitas e gastos", descricao: "Veja quanto entrou, quanto saiu e o saldo projetado para o mês." },
  { Icone: CreditCardIcon, titulo: "Cartões e faturas", descricao: "Consulte compras, totais e vencimentos dos seus cartões." },
  { Icone: Repeat2Icon, titulo: "Recorrências e parcelas", descricao: "Acompanhe os compromissos dos próximos meses." },
];

const TITULOS: Record<Etapa, string> = {
  senha: "Entre na sua conta",
  cadastro: "Cadastre a primeira conta",
  configuracao: "Configure seu autenticador",
  verificacao: "Confirme seu acesso",
};

function Apresentacao() {
  return (
    <section aria-labelledby="titulo-financeiro" className="grid content-center bg-linear-to-br from-background-secondary to-accent px-6 py-9 sm:px-10 lg:min-h-dvh lg:px-12 xl:px-16">
      <div className="mx-auto grid w-full max-w-lg gap-5 lg:gap-10">
        <h1 id="titulo-financeiro"><Marca className="w-44 max-w-full sm:w-56 lg:w-64" /></h1>
        <div className="grid gap-2 lg:gap-4">
          <h2 className="max-w-[19ch] text-2xl leading-tight font-semibold tracking-tight sm:text-3xl lg:text-[clamp(2rem,3.7vw,3.5rem)]">
            Suas finanças em um só lugar
          </h2>
          <p className="max-w-md text-sm leading-relaxed text-muted-foreground sm:text-base">
            Organize as contas da família e planeje o mês com uma visão clara do seu dinheiro.
          </p>
        </div>
        <ul className="hidden gap-5 border-t pt-7 lg:grid">
          {RECURSOS.map(({ Icone, titulo, descricao }) => (
            <li key={titulo} className="flex items-start gap-4">
              <span className="grid size-11 shrink-0 place-items-center rounded-xl bg-card text-primary-emphasis">
                <Icone className="size-5" aria-hidden="true" />
              </span>
              <div>
                <h3 className="text-sm font-semibold">{titulo}</h3>
                <p className="mt-1 text-sm text-muted-foreground">{descricao}</p>
              </div>
            </li>
          ))}
        </ul>
      </div>
    </section>
  );
}

export function FormularioAcesso({ cadastroAtivo, googleAtivo }: { cadastroAtivo: boolean; googleAtivo: boolean }) {
  const router = useRouter();
  const [etapa, setEtapa] = useState<Etapa>("senha");
  const [email, setEmail] = useState("");
  const [senha, setSenha] = useState("");
  const [codigo, setCodigo] = useState("");
  const [segredo, setSegredo] = useState("");
  const [qr, setQr] = useState("");
  const [erro, setErro] = useState("");
  const [aviso, setAviso] = useState("");
  const [enviando, setEnviando] = useState(false);
  const titulo = useRef<HTMLHeadingElement>(null);
  const etapaAnterior = useRef<Etapa>(etapa);

  useEffect(() => {
    if (etapaAnterior.current !== etapa) titulo.current?.focus();
    etapaAnterior.current = etapa;
  }, [etapa]);

  function mudarEtapa(proxima: Etapa) {
    if (proxima === "cadastro" && !cadastroAtivo) return;
    setErro("");
    setAviso("");
    setSenha("");
    setCodigo("");
    setQr("");
    setSegredo("");
    setEtapa(proxima);
  }

  async function entrar(evento: FormEvent<HTMLFormElement>) {
    evento.preventDefault();
    if (enviando) return;
    setErro("");
    setAviso("");
    setEnviando(true);
    try {
      const resultado = await api.criar<{ etapa: "configuracao" | "verificacao" }>("auth/login", { email, senha });
      setSenha("");
      if (resultado.etapa === "configuracao") {
        const dados = await api.criar<{ uri: string; segredo: string }>("auth/totp/iniciar");
        setSegredo(dados.segredo);
        setQr(await QRCode.toDataURL(dados.uri));
      }
      setEtapa(resultado.etapa);
    } catch (falha) {
      setErro(mensagemDeErro(falha));
    } finally {
      setEnviando(false);
    }
  }

  async function entrarComGoogle(credential: string): Promise<boolean> {
    if (enviando) return false;
    setErro("");
    setAviso("");
    setEnviando(true);
    try {
      await api.criar<{ etapa: "verificacao" }>("auth/google", { credential });
      mudarEtapa("verificacao");
      return true;
    } catch (falha) {
      setErro(mensagemDeErro(falha));
      return false;
    } finally {
      setEnviando(false);
    }
  }

  async function cadastrar(evento: FormEvent<HTMLFormElement>) {
    evento.preventDefault();
    if (enviando) return;
    const dados = new FormData(evento.currentTarget);
    const emailCadastro = String(dados.get("email") ?? "").trim();
    const senhaCadastro = String(dados.get("senha") ?? "");
    const token = String(dados.get("convite") ?? "").trim();
    setErro("");
    setEnviando(true);
    try {
      await api.cadastrarPrimeiraConta({ nome: String(dados.get("nome") ?? "").trim(), email: emailCadastro, senha: senhaCadastro }, token);
      setEmail(emailCadastro);
      mudarEtapa("senha");
      setAviso("Conta criada. Entre com seu e-mail e senha para configurar o autenticador.");
    } catch (falha) {
      setErro(falha instanceof ErroApi && falha.status === 404
        ? "O cadastro inicial está indisponível ou o código de instalação é inválido."
        : mensagemDeErro(falha));
    } finally {
      setEnviando(false);
    }
  }

  async function confirmar(evento: FormEvent<HTMLFormElement>) {
    evento.preventDefault();
    if (enviando) return;
    setErro("");
    setEnviando(true);
    try {
      await api.criar(etapa === "configuracao" ? "auth/totp/confirmar" : "auth/totp/verificar", { codigo });
      router.replace("/");
      router.refresh();
    } catch (falha) {
      setErro(mensagemDeErro(falha));
    } finally {
      setEnviando(false);
    }
  }

  const feedback = erro
    ? <p id="erro-acesso" role="alert" className="rounded-lg bg-destructive/10 px-3 py-2.5 text-sm text-destructive">{erro}</p>
    : null;

  return (
    <div className="grid min-h-dvh grid-cols-1 bg-background lg:grid-cols-[minmax(0,1.05fr)_minmax(0,1fr)]">
      <Apresentacao />
      <section aria-labelledby="titulo-acesso" className="grid min-w-0 place-items-center px-4 py-8 sm:px-8 lg:px-12">
        <div className="w-full max-w-md rounded-2xl bg-card p-5 ring-1 ring-border sm:p-8">
          {etapa !== "senha" && (
            <Button type="button" variant="ghost" className="-ml-2 mb-3 px-2" disabled={enviando} onClick={() => mudarEtapa("senha")}>
              <ArrowLeftIcon aria-hidden="true" /> Voltar ao login
            </Button>
          )}
          <header className="mb-6 grid gap-2">
            <h2 id="titulo-acesso" ref={titulo} tabIndex={-1} className="text-2xl leading-tight font-semibold tracking-tight">
              {TITULOS[etapa]}
            </h2>
            {etapa === "senha" && <p className="text-sm text-muted-foreground">Use seu e-mail e senha para acessar o Financeiro.</p>}
            {etapa === "cadastro" && <p className="text-sm text-muted-foreground">Use o código de instalação fornecido por quem administra o Financeiro.</p>}
          </header>
          {aviso && <p role="status" className="mb-4 rounded-lg bg-accent px-3 py-2.5 text-sm text-accent-foreground">{aviso}</p>}

          {etapa === "senha" ? (
            <>
              <form onSubmit={entrar} aria-busy={enviando} className="grid gap-4">
                <div className="grid gap-2">
                  <Label htmlFor="email">E-mail</Label>
                  <Input id="email" type="email" autoComplete="username" required value={email} onChange={(evento) => setEmail(evento.target.value)} />
                </div>
                <div className="grid gap-2">
                  <Label htmlFor="senha">Senha</Label>
                  <Input id="senha" type="password" autoComplete="current-password" required value={senha} onChange={(evento) => setSenha(evento.target.value)} />
                </div>
                {feedback}
                <Button type="submit" disabled={enviando}>{enviando ? "Entrando…" : "Entrar"}</Button>
              </form>
              <div className="mt-5 grid gap-2 border-t pt-5">
                {googleAtivo
                  ? <BotaoGoogle ocupado={enviando} aoReceber={entrarComGoogle} />
                  : <Button type="button" variant="outline" disabled>Entrar com Google</Button>}
              </div>
              <div className="mt-4 text-center">
                <Button type="button" variant="link" disabled={enviando || !cadastroAtivo} onClick={() => mudarEtapa("cadastro")}>Cadastrar primeira conta</Button>
              </div>
            </>
          ) : etapa === "cadastro" ? (
            <form onSubmit={cadastrar} aria-busy={enviando} className="grid gap-4">
              <div className="grid gap-2">
                <Label htmlFor="cadastro-nome">Nome</Label>
                <Input id="cadastro-nome" name="nome" autoComplete="name" maxLength={100} required />
              </div>
              <div className="grid gap-2">
                <Label htmlFor="cadastro-email">E-mail</Label>
                <Input id="cadastro-email" name="email" type="email" autoComplete="username" defaultValue={email} required />
              </div>
              <div className="grid gap-2">
                <Label htmlFor="cadastro-senha">Senha</Label>
                <Input id="cadastro-senha" name="senha" type="password" autoComplete="new-password" minLength={12} maxLength={128} aria-describedby="cadastro-senha-dica" required />
                <p id="cadastro-senha-dica" className="text-xs text-muted-foreground">Use ao menos 12 caracteres.</p>
              </div>
              <div className="grid gap-2">
                <Label htmlFor="cadastro-convite">Código de instalação</Label>
                <Input id="cadastro-convite" name="convite" type="password" autoComplete="off" maxLength={512} required />
              </div>
              {feedback}
              <Button type="submit" disabled={enviando}>{enviando ? "Cadastrando…" : "Cadastrar conta"}</Button>
            </form>
          ) : (
            <form onSubmit={confirmar} aria-busy={enviando} className="grid gap-4">
              {etapa === "configuracao" ? (
                <div className="grid gap-3 text-sm">
                  <p className="text-muted-foreground">Escaneie o QR code no seu aplicativo autenticador ou digite a chave abaixo.</p>
                  {qr && <img src={qr} alt="QR code para configurar o autenticador" className="mx-auto size-44 max-w-full object-contain sm:size-48" />}
                  <p className="break-all rounded-lg bg-muted p-2 font-mono text-xs">{segredo}</p>
                </div>
              ) : <p className="text-sm text-muted-foreground">Digite o código do seu aplicativo autenticador.</p>}
              <div className="grid gap-2">
                <Label htmlFor="codigo">Código de 6 dígitos</Label>
                <Input id="codigo" inputMode="numeric" pattern="[0-9]{6}" maxLength={6} autoComplete="one-time-code" required value={codigo}
                  onChange={(evento) => setCodigo(evento.target.value.replace(/\D/g, ""))} />
              </div>
              {feedback}
              <Button type="submit" disabled={enviando}>
                {enviando ? "Verificando…" : etapa === "configuracao" ? "Ativar autenticador" : "Verificar código"}
              </Button>
            </form>
          )}
        </div>
      </section>
    </div>
  );
}
