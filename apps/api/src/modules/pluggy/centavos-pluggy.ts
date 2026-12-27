import { Prisma } from "../../generated/prisma/client";

/** Converte a representação decimal do provedor; a aritmética posterior usa centavos inteiros. */
export function centavosPluggy(valor: number): number {
  return new Prisma.Decimal(valor.toString()).times(100).toDecimalPlaces(0, Prisma.Decimal.ROUND_HALF_UP).toNumber();
}
