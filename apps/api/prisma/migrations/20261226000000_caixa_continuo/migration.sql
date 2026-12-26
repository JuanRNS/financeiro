ALTER TABLE "transactions" ADD COLUMN "realizado_em" DATE;
ALTER TABLE "pluggy_movimentos"
    ADD COLUMN "ocorrido_em" TIMESTAMP(3),
    ADD COLUMN "tipo_conta" TEXT,
    ADD COLUMN "fase_banco" TEXT;

CREATE TABLE "saldo_bancario_snapshots" (
    "account_id" TEXT NOT NULL,
    "atualizado_em" TIMESTAMP(3) NOT NULL,
    "observado_em" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "item_id" TEXT,
    "subtipo" TEXT,
    "centavos" INTEGER NOT NULL,
    "extrato_desde" DATE,
    CONSTRAINT "saldo_bancario_snapshots_pkey" PRIMARY KEY ("account_id", "atualizado_em"),
    CONSTRAINT "saldo_bancario_snapshots_account_id_fkey" FOREIGN KEY ("account_id")
        REFERENCES "accounts"("id") ON DELETE CASCADE ON UPDATE CASCADE
);

CREATE TABLE "liquidacoes_ocorrencia" (
    "id" TEXT NOT NULL,
    "ocorrencia_id" TEXT NOT NULL,
    "movimento_id" TEXT,
    "data" DATE NOT NULL,
    "centavos" INTEGER NOT NULL,
    "quita_restante" BOOLEAN NOT NULL DEFAULT false,
    "criado_em" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "liquidacoes_ocorrencia_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "liquidacoes_ocorrencia_centavos_check" CHECK ("centavos" > 0),
    CONSTRAINT "liquidacoes_ocorrencia_ocorrencia_id_fkey" FOREIGN KEY ("ocorrencia_id")
        REFERENCES "transactions"("id") ON DELETE RESTRICT ON UPDATE CASCADE,
    CONSTRAINT "liquidacoes_ocorrencia_movimento_id_fkey" FOREIGN KEY ("movimento_id")
        REFERENCES "transactions"("id") ON DELETE RESTRICT ON UPDATE CASCADE
);
CREATE UNIQUE INDEX "liquidacoes_ocorrencia_movimento_id_key" ON "liquidacoes_ocorrencia"("movimento_id");
CREATE INDEX "liquidacoes_ocorrencia_ocorrencia_id_idx" ON "liquidacoes_ocorrencia"("ocorrencia_id");
