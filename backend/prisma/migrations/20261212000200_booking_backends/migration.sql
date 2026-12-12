-- Calendly et Cal.com comme agendas de réservation, à côté de Google et Outlook.
-- Additif: deux colonnes nullables, aucune donnée existante touchée.
ALTER TABLE "clients" ADD COLUMN IF NOT EXISTS "calendly_credentials" TEXT;
ALTER TABLE "clients" ADD COLUMN IF NOT EXISTS "calcom_credentials" TEXT;
