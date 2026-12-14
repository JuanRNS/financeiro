import { PrismaPg } from "@prisma/adapter-pg";
import { PrismaClient } from "../src/generated/prisma/client";

const prisma = new PrismaClient({
  adapter: new PrismaPg({ connectionString: process.env.DATABASE_URL }),
});

const CATEGORIAS_GASTO = [
  { nome: "Alimentação", cor: "#ef4444", icone: "utensils" },
  { nome: "Mercado", cor: "#f97316", icone: "shopping-cart" },
  { nome: "Transporte", cor: "#3b82f6", icone: "car" },
  { nome: "Moradia", cor: "#8b5cf6", icone: "home" },
  { nome: "Saúde", cor: "#10b981", icone: "heart-pulse" },
  { nome: "Lazer", cor: "#ec4899", icone: "gamepad-2" },
  { nome: "Educação", cor: "#06b6d4", icone: "graduation-cap" },
  { nome: "Assinaturas", cor: "#6366f1", icone: "repeat" },
  { nome: "Outros", cor: "#6b7280", icone: "ellipsis" },
];

const CATEGORIAS_RECEITA = [
  { nome: "Salário", cor: "#22c55e", icone: "banknote" },
  { nome: "Freelance", cor: "#14b8a6", icone: "briefcase" },
  { nome: "Outros", cor: "#6b7280", icone: "ellipsis" },
];

const CONTAS = [
  { nome: "Conta Corrente", tipo: "corrente" },
  { nome: "Nubank", tipo: "cartao" },
  { nome: "Dinheiro", tipo: "dinheiro" },
] as const;

async function main(): Promise<void> {
  // Só popula banco vazio: renomear/excluir padrões não pode ser desfeito a cada subida.
  if ((await prisma.user.count()) > 0) {
    console.log("seed ignorado: banco já inicializado");
    return;
  }
  const user = await prisma.user.create({ data: { nome: "Juan" } });

  for (const conta of CONTAS) {
    const salva = await prisma.account.upsert({
      where: { userId_nome: { userId: user.id, nome: conta.nome } },
      update: {},
      create: { userId: user.id, ...conta },
    });
    if (conta.tipo === "cartao") {
      await prisma.creditCard.upsert({
        where: { accountId: salva.id },
        update: {},
        create: { accountId: salva.id, diaFechamento: 3, diaVencimento: 10, limite: 500000 },
      });
    }
  }

  const categorias = [
    ...CATEGORIAS_GASTO.map((c) => ({ ...c, tipo: "gasto" as const })),
    ...CATEGORIAS_RECEITA.map((c) => ({ ...c, tipo: "receita" as const })),
  ];
  for (const categoria of categorias) {
    await prisma.category.upsert({
      where: { userId_nome_tipo: { userId: user.id, nome: categoria.nome, tipo: categoria.tipo } },
      update: {},
      create: { userId: user.id, ...categoria },
    });
  }
}

main().finally(() => prisma.$disconnect());
