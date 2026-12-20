"use client";

import Script from "next/script";
import { useEffect, useRef, useState } from "react";
import { Button } from "@/components/ui/button";
import { api } from "@/lib/api";

type ConfiguracaoGoogle = { clientId: string; nonce: string } | { clientId: null };
type ClienteGoogle = {
  initialize(config: {
    client_id: string;
    nonce: string;
    callback: (resposta: { credential: string }) => void;
  }): void;
  renderButton(elemento: HTMLElement, opcoes: {
    type: "standard";
    theme: "outline";
    size: "large";
    text: "signin_with";
    width: number;
    locale: "pt-BR";
  }): void;
};

export function BotaoGoogle({ ocupado, aoReceber }: {
  ocupado: boolean;
  aoReceber: (credencial: string) => Promise<boolean>;
}) {
  const destino = useRef<HTMLDivElement>(null);
  const receber = useRef(aoReceber);
  const bloqueado = useRef(ocupado);
  const [config, setConfig] = useState<ConfiguracaoGoogle | null>(null);
  const [carregado, setCarregado] = useState(false);
  const [falhou, setFalhou] = useState(false);
  const [tentativa, setTentativa] = useState(0);

  useEffect(() => {
    receber.current = aoReceber;
    bloqueado.current = ocupado;
  }, [aoReceber, ocupado]);

  useEffect(() => {
    let ativo = true;
    api.criar<ConfiguracaoGoogle>("auth/google/preparar", {}).then(
      (dados) => { if (ativo) setConfig(dados); },
      () => { if (ativo) setFalhou(true); },
    );
    return () => { ativo = false; };
  }, [tentativa]);

  useEffect(() => {
    if (!config?.clientId || !carregado || !destino.current) return;
    const elemento = destino.current;
    const cliente = (window as Window & { google?: { accounts: { id: ClienteGoogle } } }).google?.accounts.id;
    if (!cliente) {
      setFalhou(true);
      return;
    }

    let ativo = true;
    let larguraAnterior = 0;
    cliente.initialize({
      client_id: config.clientId,
      nonce: config.nonce,
      callback: async ({ credential }) => {
        if (!ativo || bloqueado.current) return;
        bloqueado.current = true;
        const aceito = await receber.current(credential);
        if (ativo && !aceito) {
          setConfig(null);
          setTentativa((anterior) => anterior + 1);
        }
      },
    });

    const mostrar = () => {
      const largura = Math.min(400, elemento.clientWidth);
      if (largura === 0 || largura === larguraAnterior) return;
      larguraAnterior = largura;
      elemento.replaceChildren();
      cliente.renderButton(elemento, {
        type: "standard", theme: "outline", size: "large", text: "signin_with", width: largura, locale: "pt-BR",
      });
    };
    const observador = new ResizeObserver(mostrar);
    observador.observe(elemento);
    mostrar();

    return () => {
      ativo = false;
      observador.disconnect();
      elemento.replaceChildren();
    };
  }, [config, carregado]);

  if (config?.clientId === null) {
    return <p className="text-center text-xs text-muted-foreground">O acesso com Google ainda não está configurado.</p>;
  }
  if (falhou) {
    return (
      <p role="status" className="text-center text-xs text-muted-foreground">
        O botão do Google está indisponível. Use e-mail e senha.
      </p>
    );
  }

  return (
    <>
      {config?.clientId && <Script src="https://accounts.google.com/gsi/client?hl=pt-BR" onReady={() => setCarregado(true)} onError={() => setFalhou(true)} />}
      <div ref={destino} hidden={ocupado || !config?.clientId || !carregado} />
      {(!config || !carregado || ocupado) && (
        <Button type="button" variant="outline" disabled>
          {ocupado ? "Aguarde…" : "Carregando acesso com Google…"}
        </Button>
      )}
    </>
  );
}
