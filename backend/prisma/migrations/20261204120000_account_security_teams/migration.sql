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

-- 4. Équipes: membres et invitations. Le propriétaire reste clients.user_id.
CREATE TABLE IF NOT EXISTS "client_members" (
    "id" UUID NOT NULL,
    "client_id" UUID NOT NULL,
    "user_id" UUID NOT NULL,
    "role" VARCHAR(20) NOT NULL DEFAULT 'member',
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "client_members_pkey" PRIMARY KEY ("id")
);
CREATE UNIQUE INDEX IF NOT EXISTS "client_members_user_id_key" ON "client_members"("user_id");
CREATE INDEX IF NOT EXISTS "client_members_client_id_idx" ON "client_members"("client_id");
ALTER TABLE "client_members" ADD CONSTRAINT "client_members_client_id_fkey"
    FOREIGN KEY ("client_id") REFERENCES "clients"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "client_members" ADD CONSTRAINT "client_members_user_id_fkey"
    FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;

CREATE TABLE IF NOT EXISTS "client_invitations" (
    "id" UUID NOT NULL,
    "client_id" UUID NOT NULL,
    "email" VARCHAR(255) NOT NULL,
    "role" VARCHAR(20) NOT NULL DEFAULT 'member',
    "token_hash" VARCHAR(64) NOT NULL,
    "invited_by_id" UUID,
    "expires_at" TIMESTAMP(3) NOT NULL,
    "accepted_at" TIMESTAMP(3),
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "client_invitations_pkey" PRIMARY KEY ("id")
);
CREATE UNIQUE INDEX IF NOT EXISTS "client_invitations_token_hash_key" ON "client_invitations"("token_hash");
CREATE INDEX IF NOT EXISTS "client_invitations_client_id_idx" ON "client_invitations"("client_id");
CREATE INDEX IF NOT EXISTS "client_invitations_email_idx" ON "client_invitations"("email");
ALTER TABLE "client_invitations" ADD CONSTRAINT "client_invitations_client_id_fkey"
    FOREIGN KEY ("client_id") REFERENCES "clients"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- 5. Journal d'activité. Sans clé étrangère: il survit à une suppression.
CREATE TABLE IF NOT EXISTS "audit_logs" (
    "id" UUID NOT NULL,
    "client_id" UUID,
    "user_id" UUID,
    "action" VARCHAR(64) NOT NULL,
    "target" VARCHAR(255),
    "ip" VARCHAR(64),
    "user_agent" VARCHAR(500),
    "metadata" JSONB,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "audit_logs_pkey" PRIMARY KEY ("id")
);
CREATE INDEX IF NOT EXISTS "audit_logs_client_id_created_at_idx" ON "audit_logs"("client_id", "created_at");
CREATE INDEX IF NOT EXISTS "audit_logs_user_id_created_at_idx" ON "audit_logs"("user_id", "created_at");

-- 6. Fuseau horaire du commerce, réglable dans le portail.
ALTER TABLE "clients" ADD COLUMN IF NOT EXISTS "timezone" VARCHAR(64) NOT NULL DEFAULT 'Europe/Brussels';
