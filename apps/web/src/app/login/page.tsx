import { connection } from "next/server";
import { acessoOpcional } from "@/lib/acesso-opcional";
import { FormularioAcesso } from "./formulario-acesso";

export default async function LoginPage() {
  await connection();
  return <FormularioAcesso {...acessoOpcional()} />;
}
