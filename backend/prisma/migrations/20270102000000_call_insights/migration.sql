-- Ce qu'un appel de vente a appris, et les conseils qui en sortent. Additif seulement.
ALTER TABLE "prospect_call_logs" ADD COLUMN IF NOT EXISTS "source" VARCHAR(12) NOT NULL DEFAULT 'typed';
ALTER TABLE "prospect_call_logs" ADD COLUMN IF NOT EXISTS "insights" JSONB;
ALTER TABLE "prospecting_settings" ADD COLUMN IF NOT EXISTS "coaching" JSONB;
