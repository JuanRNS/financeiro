import { expect, test } from "bun:test";
import { centavosPluggy } from "./centavos-pluggy";

test("converte montantes em centavos com arredondamento decimal simétrico", () => {
  expect(centavosPluggy(1.005)).toBe(101);
  expect(centavosPluggy(-1.005)).toBe(-101);
  expect(centavosPluggy(3726.33)).toBe(372633);
  expect(centavosPluggy(0)).toBe(0);
});
