import { PrismaService } from "../src/common/prisma.service";
import { SaldosPluggyService } from "../src/modules/pluggy/saldos-pluggy.service";

const prisma = new PrismaService();
try {
  const resultado = await new SaldosPluggyService(prisma).atualizar();
  console.log(JSON.stringify(resultado));
  if (!resultado.atualizados) process.exitCode = 1;
} catch {
  console.error("Não foi possível atualizar os saldos disponíveis da Pluggy.");
  process.exitCode = 1;
} finally {
  await prisma.$disconnect();
}
