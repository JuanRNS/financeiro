CREATE TABLE "pluggy_connections" (
    "user_id" TEXT NOT NULL,
    "item_id" TEXT NOT NULL,
    "instituicao" TEXT,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "pluggy_connections_pkey" PRIMARY KEY ("user_id", "item_id"),
    CONSTRAINT "pluggy_connections_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE
);
