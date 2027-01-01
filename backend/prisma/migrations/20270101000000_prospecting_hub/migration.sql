-- Le système de prospection : page personnelle et visites, rendez-vous de
-- démonstration, réglages du fondateur, vues du site. Additif seulement.
ALTER TABLE "prospects" ADD COLUMN IF NOT EXISTS "page_token" VARCHAR(16);
ALTER TABLE "prospects" ADD COLUMN IF NOT EXISTS "page_visits" INTEGER NOT NULL DEFAULT 0;
ALTER TABLE "prospects" ADD COLUMN IF NOT EXISTS "last_visit_at" TIMESTAMP(3);
ALTER TABLE "prospects" ADD COLUMN IF NOT EXISTS "last_visit_alert_at" TIMESTAMP(3);
ALTER TABLE "prospects" ADD COLUMN IF NOT EXISTS "call_test_result" VARCHAR(20);
ALTER TABLE "prospects" ADD COLUMN IF NOT EXISTS "call_test_at" TIMESTAMP(3);
ALTER TABLE "prospects" ADD COLUMN IF NOT EXISTS "enriched_at" TIMESTAMP(3);
ALTER TABLE "prospects" ADD COLUMN IF NOT EXISTS "heat" INTEGER NOT NULL DEFAULT 0;
ALTER TABLE "prospects" ADD COLUMN IF NOT EXISTS "heat_reasons" TEXT[] DEFAULT ARRAY[]::TEXT[];

CREATE UNIQUE INDEX IF NOT EXISTS "prospects_page_token_key" ON "prospects"("page_token");
CREATE INDEX IF NOT EXISTS "prospects_heat_idx" ON "prospects"("heat");
CREATE INDEX IF NOT EXISTS "prospects_last_visit_at_idx" ON "prospects"("last_visit_at");
CREATE INDEX IF NOT EXISTS "prospects_enriched_at_idx" ON "prospects"("enriched_at");

CREATE TABLE IF NOT EXISTS "prospect_visits" (
    "id" UUID NOT NULL,
    "prospect_id" UUID NOT NULL,
    "kind" VARCHAR(20) NOT NULL DEFAULT 'open',
    "source" VARCHAR(20),
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "prospect_visits_pkey" PRIMARY KEY ("id")
);
CREATE INDEX IF NOT EXISTS "prospect_visits_prospect_id_created_at_idx" ON "prospect_visits"("prospect_id", "created_at");
CREATE INDEX IF NOT EXISTS "prospect_visits_created_at_idx" ON "prospect_visits"("created_at");

CREATE TABLE IF NOT EXISTS "demo_appointments" (
    "id" UUID NOT NULL,
    "prospect_id" UUID,
    "token" VARCHAR(40) NOT NULL,
    "starts_at" TIMESTAMP(3) NOT NULL,
    "duration_minutes" INTEGER NOT NULL DEFAULT 30,
    "mode" VARCHAR(10) NOT NULL DEFAULT 'phone',
    "status" VARCHAR(15) NOT NULL DEFAULT 'booked',
    "source" VARCHAR(15) NOT NULL DEFAULT 'manual',
    "name" VARCHAR(200) NOT NULL,
    "business_name" VARCHAR(300),
    "phone" VARCHAR(50),
    "email" VARCHAR(255),
    "address" VARCHAR(500),
    "note" VARCHAR(1000),
    "lang" VARCHAR(5) NOT NULL DEFAULT 'fr',
    "notify" BOOLEAN NOT NULL DEFAULT true,
    "reminder_sent_at" TIMESTAMP(3),
    "cancelled_at" TIMESTAMP(3),
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,
    CONSTRAINT "demo_appointments_pkey" PRIMARY KEY ("id")
);
CREATE UNIQUE INDEX IF NOT EXISTS "demo_appointments_token_key" ON "demo_appointments"("token");
CREATE INDEX IF NOT EXISTS "demo_appointments_starts_at_idx" ON "demo_appointments"("starts_at");
CREATE INDEX IF NOT EXISTS "demo_appointments_prospect_id_idx" ON "demo_appointments"("prospect_id");
CREATE INDEX IF NOT EXISTS "demo_appointments_status_starts_at_idx" ON "demo_appointments"("status", "starts_at");
-- Le fondateur est seul : deux rendez-vous actifs ne peuvent pas commencer en
-- même temps, quoi que fasse le code au-dessus.
CREATE UNIQUE INDEX IF NOT EXISTS "demo_appointments_one_at_a_time" ON "demo_appointments"("starts_at") WHERE "status" = 'booked';

CREATE TABLE IF NOT EXISTS "prospecting_settings" (
    "id" VARCHAR(20) NOT NULL DEFAULT 'main',
    "booking_open" BOOLEAN NOT NULL DEFAULT false,
    "week_hours" JSONB,
    "slot_minutes" INTEGER NOT NULL DEFAULT 30,
    "buffer_minutes" INTEGER NOT NULL DEFAULT 30,
    "min_notice_hours" INTEGER NOT NULL DEFAULT 12,
    "horizon_days" INTEGER NOT NULL DEFAULT 21,
    "modes" TEXT[] DEFAULT ARRAY['phone', 'visit']::TEXT[],
    "blocked_days" TEXT[] DEFAULT ARRAY[]::TEXT[],
    "host_name" VARCHAR(80),
    "host_phone" VARCHAR(50),
    "visit_alerts" BOOLEAN NOT NULL DEFAULT true,
    "updated_at" TIMESTAMP(3) NOT NULL,
    CONSTRAINT "prospecting_settings_pkey" PRIMARY KEY ("id")
);

CREATE TABLE IF NOT EXISTS "site_page_views" (
    "day" DATE NOT NULL,
    "path" VARCHAR(100) NOT NULL,
    "source" VARCHAR(60) NOT NULL DEFAULT 'direct',
    "views" INTEGER NOT NULL DEFAULT 0,
    CONSTRAINT "site_page_views_pkey" PRIMARY KEY ("day", "path", "source")
);

DO $$ BEGIN
  ALTER TABLE "prospect_visits" ADD CONSTRAINT "prospect_visits_prospect_id_fkey"
    FOREIGN KEY ("prospect_id") REFERENCES "prospects"("id") ON DELETE CASCADE ON UPDATE CASCADE;
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

DO $$ BEGIN
  ALTER TABLE "demo_appointments" ADD CONSTRAINT "demo_appointments_prospect_id_fkey"
    FOREIGN KEY ("prospect_id") REFERENCES "prospects"("id") ON DELETE SET NULL ON UPDATE CASCADE;
EXCEPTION WHEN duplicate_object THEN NULL; END $$;
