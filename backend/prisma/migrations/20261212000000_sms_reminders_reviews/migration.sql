-- Rappels SMS « 1 = confirmer, 2 = annuler » et demandes d'avis Google.
-- Additive: colonnes nullables et nouvelles tables seulement.

ALTER TABLE "client_bookings" ADD COLUMN IF NOT EXISTS "reminder_sms_sent_at" TIMESTAMP(3);
ALTER TABLE "client_bookings" ADD COLUMN IF NOT EXISTS "sms_confirmed_at" TIMESTAMP(3);
ALTER TABLE "client_bookings" ADD COLUMN IF NOT EXISTS "sms_reply_action" VARCHAR(20);

CREATE TABLE IF NOT EXISTS "sms_automation_settings" (
  "id" UUID NOT NULL,
  "client_id" UUID NOT NULL,
  "reminders_enabled" BOOLEAN NOT NULL DEFAULT true,
  "reminder_hour" INTEGER NOT NULL DEFAULT 18,
  "reviews_enabled" BOOLEAN NOT NULL DEFAULT false,
  "review_url" VARCHAR(500),
  "review_cooldown_days" INTEGER NOT NULL DEFAULT 90,
  "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updated_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "sms_automation_settings_pkey" PRIMARY KEY ("id")
);
CREATE UNIQUE INDEX IF NOT EXISTS "sms_automation_settings_client_id_key" ON "sms_automation_settings"("client_id");
ALTER TABLE "sms_automation_settings" ADD CONSTRAINT "sms_automation_settings_client_id_fkey"
  FOREIGN KEY ("client_id") REFERENCES "clients"("id") ON DELETE CASCADE ON UPDATE CASCADE;

CREATE TABLE IF NOT EXISTS "sms_opt_outs" (
  "id" UUID NOT NULL,
  "client_id" UUID NOT NULL,
  "phone" VARCHAR(50) NOT NULL,
  "keyword" VARCHAR(30),
  "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "sms_opt_outs_pkey" PRIMARY KEY ("id")
);
CREATE UNIQUE INDEX IF NOT EXISTS "sms_opt_outs_client_id_phone_key" ON "sms_opt_outs"("client_id", "phone");
ALTER TABLE "sms_opt_outs" ADD CONSTRAINT "sms_opt_outs_client_id_fkey"
  FOREIGN KEY ("client_id") REFERENCES "clients"("id") ON DELETE CASCADE ON UPDATE CASCADE;

CREATE TABLE IF NOT EXISTS "review_requests" (
  "id" UUID NOT NULL,
  "client_id" UUID NOT NULL,
  "phone" VARCHAR(50) NOT NULL,
  "booking_id" UUID,
  "client_call_id" UUID,
  "token" VARCHAR(64) NOT NULL,
  "status" VARCHAR(20) NOT NULL DEFAULT 'pending',
  "sent_at" TIMESTAMP(3),
  "clicked_at" TIMESTAMP(3),
  "click_count" INTEGER NOT NULL DEFAULT 0,
  "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "review_requests_pkey" PRIMARY KEY ("id")
);
CREATE UNIQUE INDEX IF NOT EXISTS "review_requests_booking_id_key" ON "review_requests"("booking_id");
CREATE UNIQUE INDEX IF NOT EXISTS "review_requests_client_call_id_key" ON "review_requests"("client_call_id");
CREATE UNIQUE INDEX IF NOT EXISTS "review_requests_token_key" ON "review_requests"("token");
CREATE INDEX IF NOT EXISTS "review_requests_client_id_phone_created_at_idx" ON "review_requests"("client_id", "phone", "created_at");
CREATE INDEX IF NOT EXISTS "review_requests_client_id_created_at_idx" ON "review_requests"("client_id", "created_at");
ALTER TABLE "review_requests" ADD CONSTRAINT "review_requests_client_id_fkey"
  FOREIGN KEY ("client_id") REFERENCES "clients"("id") ON DELETE CASCADE ON UPDATE CASCADE;
