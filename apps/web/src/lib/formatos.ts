import { mesDe, reaisParaCentavos } from "@financeiro/shared";
import type { DataISO, Mes } from "@financeiro/shared";

export type Leitura = { ok: true; centavos: number } | { ok: false; erro: string };

const MES_VALIDO = /^\d{4}-(0[1-9]|1[0-2])$/;
const NOME_DO_MES = new Intl.DateTimeFormat("pt-BR", { month: "long", year: "numeric", timeZone: "UTC" });

function converter(texto: string): Leitura {
  try {
    return { ok: true, centavos: reaisParaCentavos(texto) };
  } catch (erro) {
    return { ok: false, erro: erro instanceof Error ? erro.message : "valor inválido" };
  }
}

/** Valor positivo digitado em reais ("120,50"). */
export function lerValor(texto: string): Leitura {
  return texto.trim() === "" ? { ok: false, erro: "informe o valor" } : converter(texto);
}

/** Saldo inicial: vazio ou zero valem 0 e aceita sinal negativo. */
export function lerSaldo(texto: string): Leitura {
  const limpo = texto.trim();
  if (limpo === "" || /^0+(,0{1,2})?$/.test(limpo)) return { ok: true, centavos: 0 };
  const negativo = limpo.startsWith("-");
  const leitura = converter(negativo ? limpo.slice(1) : limpo);
  return leitura.ok && negativo ? { ok: true, centavos: -leitura.centavos } : leitura;
}

/** Centavos no formato aceito pelo campo de valor, sem separador de milhar. */
export function centavosParaTexto(centavos: number): string {
  const absoluto = Math.abs(centavos);
  const texto = `${Math.floor(absoluto / 100)},${String(absoluto % 100).padStart(2, "0")}`;
  return centavos < 0 ? `-${texto}` : texto;
}

export function formatarData(data: DataISO): string {
  const [ano, mes, dia] = data.split("-");
  return `${dia}/${mes}/${ano}`;
}

export function mesDaUrl(parametro: string | null, hoje: DataISO): Mes {
  return parametro !== null && MES_VALIDO.test(parametro) ? parametro : mesDe(hoje);
}

export function nomeDoMes(mes: Mes): string {
  const nome = NOME_DO_MES.format(new Date(`${mes}-01T00:00:00Z`));
  return nome.charAt(0).toUpperCase() + nome.slice(1);
}
