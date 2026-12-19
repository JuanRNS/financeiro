"use client";

import { formatarCentavos } from "@financeiro/shared";
import { useEffect, useState } from "react";

export function NumeroAnimado({ centavos }: { centavos: number }) {
  const [exibido, setExibido] = useState(centavos);

  useEffect(() => {
    const movimento = window.matchMedia("(prefers-reduced-motion: reduce)");
    if (movimento.matches || centavos === 0) {
      setExibido(centavos);
      return;
    }

    const inicio = performance.now();
    let quadro: number;

    function animar(agora: number) {
      const progresso = Math.min((agora - inicio) / 650, 1);
      setExibido(Math.round(centavos * (1 - (1 - progresso) ** 3)));
      if (progresso < 1) quadro = requestAnimationFrame(animar);
    }

    function respeitarPreferencia() {
      if (!movimento.matches) return;
      cancelAnimationFrame(quadro);
      setExibido(centavos);
    }

    setExibido(0);
    quadro = requestAnimationFrame(animar);
    movimento.addEventListener("change", respeitarPreferencia);
    return () => {
      cancelAnimationFrame(quadro);
      movimento.removeEventListener("change", respeitarPreferencia);
    };
  }, [centavos]);

  return (
    <>
      <span aria-hidden="true">{formatarCentavos(exibido)}</span>
      <span className="sr-only">{formatarCentavos(centavos)}</span>
    </>
  );
}
