ALTER TABLE "accounts" ADD COLUMN "pluggy_conta_id" TEXT;
CREATE UNIQUE INDEX "accounts_pluggy_conta_id_key" ON "accounts"("pluggy_conta_id");

CREATE TABLE "pluggy_movimentos" (
  "user_id" TEXT NOT NULL,
  "external_id" TEXT NOT NULL,
  "item_id" TEXT NOT NULL,
  "conta_id" TEXT NOT NULL,
  "conta_nome" TEXT NOT NULL,
  "data" DATE,
  "centavos" INTEGER,
  "descricao" TEXT NOT NULL,
  "motivo" TEXT NOT NULL,
  "recebido_em" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "pluggy_movimentos_pkey" PRIMARY KEY ("user_id", "external_id"),
  CONSTRAINT "pluggy_movimentos_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE
);
CREATE INDEX "pluggy_movimentos_user_id_data_idx" ON "pluggy_movimentos"("user_id", "data");
