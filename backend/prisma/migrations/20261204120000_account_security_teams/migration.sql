-- Sécurité du compte et équipes (04/12/2026). Uniquement additif.

-- 1. Sessions révocables: la version portée par chaque jeton.
ALTER TABLE "users" ADD COLUMN IF NOT EXISTS "token_version" INTEGER NOT NULL DEFAULT 0;
