import "reflect-metadata";
import { NestFactory } from "@nestjs/core";
import { AppModule } from "./app.module";
import { configurarApp } from "./common/configurar-app";

const PORTA_PADRAO = 3001;

const app = await NestFactory.create(AppModule);
configurarApp(app);
app.enableShutdownHooks();
await app.listen(Number(process.env.PORT ?? PORTA_PADRAO));
