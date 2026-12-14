-- DropIndex
DROP INDEX "transactions_recurrence_id_mes_competencia_key";

-- CreateIndex
CREATE UNIQUE INDEX "transactions_recurrence_id_data_compra_key" ON "transactions"("recurrence_id", "data_compra");
