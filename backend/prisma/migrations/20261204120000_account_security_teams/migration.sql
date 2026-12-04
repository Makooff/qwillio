-- Sécurité du compte et équipes (04/12/2026). Uniquement additif.

-- 1. Sessions révocables: la version portée par chaque jeton.
ALTER TABLE "users" ADD COLUMN IF NOT EXISTS "token_version" INTEGER NOT NULL DEFAULT 0;

-- 2. Verrouillage après cinq échecs de connexion consécutifs.
ALTER TABLE "users" ADD COLUMN IF NOT EXISTS "failed_login_count" INTEGER NOT NULL DEFAULT 0;
ALTER TABLE "users" ADD COLUMN IF NOT EXISTS "locked_until" TIMESTAMP(3);
