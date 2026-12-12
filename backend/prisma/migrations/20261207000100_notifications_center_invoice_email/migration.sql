-- Préférences de notification par membre, cloche du portail, adresse de facturation.
-- Additive : deux tables neuves et une colonne nullable.

ALTER TABLE "clients" ADD COLUMN IF NOT EXISTS "invoice_email" VARCHAR(255);

CREATE TABLE IF NOT EXISTS "member_notification_prefs" (
  "id" UUID NOT NULL DEFAULT gen_random_uuid(),
  "client_id" UUID NOT NULL,
  "user_id" UUID NOT NULL,
  "prefs" JSONB NOT NULL DEFAULT '{}',
  "sms_phone" VARCHAR(50),
  "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updated_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "member_notification_prefs_pkey" PRIMARY KEY ("id")
);
CREATE UNIQUE INDEX IF NOT EXISTS "member_notification_prefs_client_id_user_id_key"
  ON "member_notification_prefs"("client_id", "user_id");
ALTER TABLE "member_notification_prefs" ADD CONSTRAINT "member_notification_prefs_client_id_fkey"
  FOREIGN KEY ("client_id") REFERENCES "clients"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "member_notification_prefs" ADD CONSTRAINT "member_notification_prefs_user_id_fkey"
  FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;

CREATE TABLE IF NOT EXISTS "portal_notifications" (
  "id" UUID NOT NULL DEFAULT gen_random_uuid(),
  "client_id" UUID NOT NULL,
  "user_id" UUID NOT NULL,
  "type" VARCHAR(40) NOT NULL,
  "data" JSONB NOT NULL DEFAULT '{}',
  "link" VARCHAR(300),
  "read_at" TIMESTAMP(3),
  "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "portal_notifications_pkey" PRIMARY KEY ("id")
);
CREATE INDEX IF NOT EXISTS "portal_notifications_user_id_client_id_read_at_idx"
  ON "portal_notifications"("user_id", "client_id", "read_at");
CREATE INDEX IF NOT EXISTS "portal_notifications_client_id_type_created_at_idx"
  ON "portal_notifications"("client_id", "type", "created_at");
ALTER TABLE "portal_notifications" ADD CONSTRAINT "portal_notifications_client_id_fkey"
  FOREIGN KEY ("client_id") REFERENCES "clients"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "portal_notifications" ADD CONSTRAINT "portal_notifications_user_id_fkey"
  FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- Même politique RLS, inerte, que 20261205000000_tenant_rls_policies (docs/RLS-RUNBOOK.md).
DO $$
DECLARE
  t text;
  rel regclass;
  expr text;
  tenant_tables text[] := ARRAY[
    'member_notification_prefs',
    'portal_notifications'
  ];
BEGIN
  FOREACH t IN ARRAY tenant_tables LOOP
    rel := to_regclass(format('%I.%I', current_schema(), t));
    IF rel IS NULL THEN
      RAISE NOTICE 'tenant_rls: table % absente, ignorée', t;
      CONTINUE;
    END IF;
    IF NOT EXISTS (
      SELECT 1 FROM pg_class c
      WHERE c.oid = rel AND pg_has_role(current_user, c.relowner, 'MEMBER')
    ) THEN
      RAISE NOTICE 'tenant_rls: table % n''appartient pas à %, ignorée', t, current_user;
      CONTINUE;
    END IF;
    expr := format(
      '(current_user <> %L OR current_setting(''app.rls_bypass'', true) = ''on'' OR %s)',
      'qwillio_app', 'client_id = NULLIF(current_setting(''app.client_id'', true), '''')::uuid'
    );
    IF NOT EXISTS (
      SELECT 1 FROM pg_policies
      WHERE schemaname = current_schema() AND tablename = t AND policyname = 'tenant_isolation'
    ) THEN
      EXECUTE format(
        'CREATE POLICY tenant_isolation ON %s AS PERMISSIVE FOR ALL USING %s WITH CHECK %s',
        rel, expr, expr
      );
    END IF;
    EXECUTE format('ALTER TABLE %s ENABLE ROW LEVEL SECURITY', rel);
  END LOOP;
END $$;
