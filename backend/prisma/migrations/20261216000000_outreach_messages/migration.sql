-- Fil des échanges de prospection : envois manuels et réponses reçues.
CREATE TABLE IF NOT EXISTS "outreach_messages" (
    "id" UUID NOT NULL,
    "prospect_id" UUID,
    "channel" VARCHAR(10) NOT NULL,
    "direction" VARCHAR(5) NOT NULL,
    "to_address" VARCHAR(255) NOT NULL,
    "from_address" VARCHAR(255) NOT NULL,
    "subject" VARCHAR(500),
    "template_id" VARCHAR(60),
    "provider_id" VARCHAR(100),
    "status" VARCHAR(20) NOT NULL DEFAULT 'sent',
    "excerpt" TEXT,
    "error" VARCHAR(500),
    "delivered_at" TIMESTAMP(3),
    "opened_at" TIMESTAMP(3),
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,
    CONSTRAINT "outreach_messages_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX IF NOT EXISTS "outreach_messages_provider_id_key" ON "outreach_messages"("provider_id");
CREATE INDEX IF NOT EXISTS "outreach_messages_prospect_id_created_at_idx" ON "outreach_messages"("prospect_id", "created_at");
CREATE INDEX IF NOT EXISTS "outreach_messages_created_at_idx" ON "outreach_messages"("created_at");

DO $$ BEGIN
  ALTER TABLE "outreach_messages" ADD CONSTRAINT "outreach_messages_prospect_id_fkey"
    FOREIGN KEY ("prospect_id") REFERENCES "prospects"("id") ON DELETE SET NULL ON UPDATE CASCADE;
EXCEPTION WHEN duplicate_object THEN NULL; END $$;
