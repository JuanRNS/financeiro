ALTER TABLE "credit_cards" ADD COLUMN "pluggy_id" TEXT;
CREATE UNIQUE INDEX "credit_cards_pluggy_id_key" ON "credit_cards"("pluggy_id");

CREATE TYPE "TipoContratoCredito" AS ENUM ('emprestimo', 'financiamento', 'outro');

CREATE TABLE "loans" (
    "id" TEXT NOT NULL,
    "user_id" TEXT NOT NULL,
    "pluggy_id" TEXT,
    "instituicao" TEXT NOT NULL,
    "descricao" TEXT NOT NULL,
    "tipo" "TipoContratoCredito" NOT NULL,
    "valor_contratado_centavos" INTEGER,
    "saldo_devedor_centavos" INTEGER,
    "proxima_parcela_centavos" INTEGER,
    "data_contrato" DATE,
    "data_vencimento" DATE,
    "data_quitacao" DATE,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "loans_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "loans_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE
);

CREATE UNIQUE INDEX "loans_user_id_pluggy_id_key" ON "loans"("user_id", "pluggy_id");
