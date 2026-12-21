import { PrismaService } from "../src/common/prisma.service";
import { Relogio } from "../src/common/relogio";
import { FaturasPluggyService } from "../src/modules/pluggy/faturas-pluggy.service";

const prisma = new PrismaService();
try {
  const resultado = await new FaturasPluggyService(prisma, new Relogio()).consultar();
  console.log(JSON.stringify(resultado));
  if (!resultado.consultados || resultado.falhas) process.exitCode = 1;
} catch {
  console.error("Não foi possível atualizar as faturas da Pluggy.");
  process.exitCode = 1;
} finally {
  await prisma.$disconnect();
}
