-- Page publique de réservation : un interrupteur, éteint par défaut.
ALTER TABLE "chat_channel_settings" ADD COLUMN IF NOT EXISTS "booking_page_enabled" BOOLEAN NOT NULL DEFAULT false;
