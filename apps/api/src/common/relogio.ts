import { Injectable } from "@nestjs/common";
import { hojeSP } from "@financeiro/shared";
import type { DataISO } from "@financeiro/shared";

/** Fonte única de "hoje" em São Paulo; os testes a substituem por uma data fixa. */
@Injectable()
export class Relogio {
  hoje(): DataISO {
    return hojeSP();
  }
}
