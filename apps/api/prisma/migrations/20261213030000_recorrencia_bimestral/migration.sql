ALTER TABLE "recurrences" ADD COLUMN "intervalo_meses" INTEGER NOT NULL DEFAULT 1;
ALTER TABLE "recurrences" ADD CONSTRAINT "recurrences_intervalo_meses_valido" CHECK ("intervalo_meses" IN (1, 2));
