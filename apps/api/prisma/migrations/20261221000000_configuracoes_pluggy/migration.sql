CREATE TABLE "pluggy_configuracoes" (
    "user_id" TEXT NOT NULL,
    "inicio_historico" DATE,
    "horarios_movimentos" TEXT[] NOT NULL,
    "horarios_faturas" TEXT[] NOT NULL,
    CONSTRAINT "pluggy_configuracoes_pkey" PRIMARY KEY ("user_id"),
    CONSTRAINT "pluggy_configuracoes_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE
);
