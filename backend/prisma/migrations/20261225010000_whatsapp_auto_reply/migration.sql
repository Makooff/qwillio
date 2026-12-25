-- L'IA répond aussi sur WhatsApp : un interrupteur, éteint par défaut.
ALTER TABLE "chat_channel_settings" ADD COLUMN IF NOT EXISTS "whatsapp_auto_reply_enabled" BOOLEAN NOT NULL DEFAULT false;
