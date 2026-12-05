-- Sécurité du compte et équipes (04/12/2026). Uniquement additif.

-- 1. Sessions révocables: la version portée par chaque jeton.
ALTER TABLE "users" ADD COLUMN IF NOT EXISTS "token_version" INTEGER NOT NULL DEFAULT 0;

-- 2. Verrouillage après cinq échecs de connexion consécutifs.
ALTER TABLE "users" ADD COLUMN IF NOT EXISTS "failed_login_count" INTEGER NOT NULL DEFAULT 0;
ALTER TABLE "users" ADD COLUMN IF NOT EXISTS "locked_until" TIMESTAMP(3);

-- 3. Double authentification (TOTP). Secrets chiffrés côté application.
ALTER TABLE "users" ADD COLUMN IF NOT EXISTS "mfa_enabled" BOOLEAN NOT NULL DEFAULT false;
ALTER TABLE "users" ADD COLUMN IF NOT EXISTS "mfa_secret" TEXT;
ALTER TABLE "users" ADD COLUMN IF NOT EXISTS "mfa_pending_secret" TEXT;
ALTER TABLE "users" ADD COLUMN IF NOT EXISTS "mfa_recovery_codes" TEXT[] DEFAULT ARRAY[]::TEXT[];
ALTER TABLE "users" ADD COLUMN IF NOT EXISTS "mfa_last_used_step" INTEGER;
ALTER TABLE "users" ADD COLUMN IF NOT EXISTS "mfa_enabled_at" TIMESTAMP(3);
