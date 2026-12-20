"use client";

import { createContext, useContext, useEffect, useMemo, useState } from "react";
import type { ReactNode } from "react";
import { CHAVE_PREFERENCIAS, CONSULTA_TEMA_CLARO, DESTAQUES, PADRAO, TEMAS } from "./configuracao";

type Tema = (typeof TEMAS)[number];
type Destaque = (typeof DESTAQUES)[number];
type Estado = { tema: Tema; accent: Destaque; ocultar: boolean };
type Preferencias = Estado & {
  alternarPrivacidade: () => void;
  definirTema: (tema: Tema) => void;
  definirAccent: (accent: Destaque) => void;
};

const Contexto = createContext<Preferencias | null>(null);
const Privacidade = createContext(false);

function lerPreferencias(): Estado {
  try {
    const dados = JSON.parse(localStorage.getItem(CHAVE_PREFERENCIAS) ?? "{}") as Partial<Estado> | null;
    return {
      tema: TEMAS.find((tema) => tema === dados?.tema) ?? PADRAO.tema,
      accent: DESTAQUES.find((accent) => accent === dados?.accent) ?? PADRAO.accent,
      ocultar: dados?.ocultar === true,
    };
  } catch {
    return PADRAO;
  }
}

export function PreferenciasProvider({ children }: { children: ReactNode }) {
  const [salvas, setPreferencias] = useState<Estado | null>(null);
  const atuais = salvas ?? PADRAO;
  const { tema, accent } = atuais;

  useEffect(() => {
    setPreferencias(lerPreferencias());
  }, []);

  useEffect(() => {
    if (!salvas) return;
    try { localStorage.setItem(CHAVE_PREFERENCIAS, JSON.stringify(salvas)); } catch { /* A sessão continua utilizável. */ }
  }, [salvas]);

  const prontas = salvas !== null;
  useEffect(() => {
    if (!prontas) return;
    const consulta = window.matchMedia(CONSULTA_TEMA_CLARO);
    const raiz = document.documentElement;
    const aplicarTema = () => {
      raiz.dataset.theme = tema === "system" ? (consulta.matches ? "light" : "dark") : tema;
    };
    aplicarTema();
    if (tema !== "system") return;
    consulta.addEventListener("change", aplicarTema);
    return () => consulta.removeEventListener("change", aplicarTema);
  }, [prontas, tema]);

  useEffect(() => {
    if (prontas) document.documentElement.dataset.accent = accent;
  }, [prontas, accent]);

  const valor = useMemo<Preferencias>(() => ({
    ...atuais,
    alternarPrivacidade: () => setPreferencias((anterior) => {
      const estado = anterior ?? lerPreferencias();
      return { ...estado, ocultar: !estado.ocultar };
    }),
    definirTema: (tema) => setPreferencias((anterior) => ({ ...anterior ?? lerPreferencias(), tema })),
    definirAccent: (accent) => setPreferencias((anterior) => ({ ...anterior ?? lerPreferencias(), accent })),
  }), [atuais]);

  return (
    <Contexto.Provider value={valor}>
      <Privacidade.Provider value={atuais.ocultar}>{children}</Privacidade.Provider>
    </Contexto.Provider>
  );
}

export function usePrivacidade(): boolean {
  return useContext(Privacidade);
}

export function usePreferencias(): Preferencias {
  const contexto = useContext(Contexto);
  if (!contexto) throw new Error("PreferenciasProvider ausente.");
  return contexto;
}
