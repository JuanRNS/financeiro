ALTER TABLE "credit_cards" ADD COLUMN "pluggy_faturas_consultadas_em" TIMESTAMP(3);

CREATE TABLE "pluggy_bills" (
    "account_id" TEXT NOT NULL,
    "pluggy_id" TEXT NOT NULL,
    "vencimento" DATE NOT NULL,
    "fechamento" DATE,
    "total_centavos" INTEGER NOT NULL,
    CONSTRAINT "pluggy_bills_pkey" PRIMARY KEY ("account_id", "pluggy_id"),
    CONSTRAINT "pluggy_bills_account_id_fkey" FOREIGN KEY ("account_id") REFERENCES "credit_cards"("account_id") ON DELETE RESTRICT ON UPDATE CASCADE
);
