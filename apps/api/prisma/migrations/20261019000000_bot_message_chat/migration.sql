-- AlterTable
ALTER TABLE "bot_messages" ADD COLUMN     "chat_id" TEXT;

-- CreateIndex
CREATE INDEX "bot_messages_user_id_chat_id_status_idx" ON "bot_messages"("user_id", "chat_id", "status");
