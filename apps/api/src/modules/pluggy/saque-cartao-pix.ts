export function ehSaqueCartaoPix(descricao: string | null | undefined): boolean {
  return /^\s*SAQUE\s+CART[AÃ]O\s+TRANSF(?:ER[ÊE]NCIA)?\s+PIX\b/iu.test(descricao ?? "");
}
