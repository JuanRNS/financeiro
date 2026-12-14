import { Global, Module } from "@nestjs/common";
import { Relogio } from "./relogio";

@Global()
@Module({ providers: [Relogio], exports: [Relogio] })
export class RelogioModule {}
