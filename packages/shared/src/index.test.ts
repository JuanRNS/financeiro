import { expect, test } from "bun:test";
import * as shared from "./index";

test("pacote carrega", () => expect(typeof shared).toBe("object"));
