"use client";

import { useRouter } from "next/navigation";
import { useRef, useState } from "react";
import QRCode from "qrcode";
import { api, mensagemDeErro } from "@/lib/api";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";

type Etapa = "senha" | "configuracao" | "verificacao";

export default function LoginPage() {
  const router = useRouter();
  const [etapa, setEtapa] = useState<Etapa>("senha");
  const [email, setEmail] = useState("");
  const [senha, setSenha] = useState("");
  const [codigo, setCodigo] = useState("");
  const [segredo, setSegredo] = useState("");
  const [qr, setQr] = useState("");
  const [erro, setErro] = useState("");
  const [enviando, setEnviando] = useState(false);
  const campoInicial = useRef<HTMLInputElement>(null);

  async function entrar(evento: React.FormEvent) {
    evento.preventDefault(); setErro(""); setEnviando(true);
    try {
      const resultado = await api.criar<{ etapa: "configuracao" | "verificacao" }>("auth/login", { email, senha });
      setSenha("");
      if (resultado.etapa === "configuracao") {
        const dados = await api.criar<{ uri: string; segredo: string }>("auth/totp/iniciar");
        setSegredo(dados.segredo);
        setQr(await QRCode.toDataURL(dados.uri));
        setEtapa("configuracao");
      } else setEtapa("verificacao");
    } catch (e) { setErro(mensagemDeErro(e)); } finally { setEnviando(false); }
  }

  async function confirmar(evento: React.FormEvent) {
    evento.preventDefault(); setErro(""); setEnviando(true);
    try {
      await api.criar(etapa === "configuracao" ? "auth/totp/confirmar" : "auth/totp/verificar", { codigo });
      router.replace("/"); router.refresh();
    } catch (e) { setErro(mensagemDeErro(e)); } finally { setEnviando(false); }
  }

  return <div className="grid min-h-screen place-items-center bg-background px-4 py-10"><div className="w-full max-w-md rounded-2xl border border-border bg-card p-6 shadow-sm sm:p-8">
    <div className="mb-6 flex items-center gap-3"><span className="grid size-10 place-items-center rounded-lg bg-primary font-bold text-primary-foreground">F</span><div><h1 className="text-xl font-semibold">Financeiro</h1><p className="text-sm text-muted-foreground">Acesso à sua conta</p></div></div>
    {etapa === "senha" ? <form onSubmit={entrar} className="grid gap-5">
      <div className="grid gap-2"><Label htmlFor="email">Email</Label><Input ref={campoInicial} id="email" type="email" autoComplete="username" required value={email} onChange={(e) => setEmail(e.target.value)} /></div>
      <div className="grid gap-2"><Label htmlFor="senha">Senha</Label><Input id="senha" type="password" autoComplete="current-password" required value={senha} onChange={(e) => setSenha(e.target.value)} /></div>
      <Button disabled={enviando}>Entrar</Button>
    </form> : <form onSubmit={confirmar} className="grid gap-5">
      {etapa === "configuracao" && <div className="grid gap-3 text-sm"><p>Adicione esta conta ao seu aplicativo autenticador. Escaneie o QR code ou digite a chave abaixo.</p>{qr && <img src={qr} alt="QR code para configurar o autenticador" className="mx-auto size-48" />}<p className="break-all rounded bg-muted p-2 font-mono text-xs">{segredo}</p></div>}
      {etapa === "verificacao" && <p className="text-sm text-muted-foreground">Digite o código do aplicativo autenticador.</p>}
      <div className="grid gap-2"><Label htmlFor="codigo">Código de 6 dígitos</Label><Input id="codigo" inputMode="numeric" pattern="[0-9]{6}" maxLength={6} autoComplete="one-time-code" required value={codigo} onChange={(e) => setCodigo(e.target.value.replace(/\D/g, ""))} /></div>
      <Button disabled={enviando}>{etapa === "configuracao" ? "Ativar MFA" : "Verificar código"}</Button>
      <Button type="button" variant="outline" onClick={() => { setEtapa("senha"); setCodigo(""); setQr(""); setSegredo(""); }}>Voltar</Button>
    </form>}
    {erro && <p role="alert" className="mt-4 text-sm text-destructive">{erro}</p>}
  </div></div>;
}
