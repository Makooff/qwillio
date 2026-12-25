-- Acompte demandé par SMS après une réservation. L'argent va directement sur le
-- compte Stripe du commerce (Stripe Connect) : Qwillio ne l'encaisse jamais.
CREATE TABLE IF NOT EXISTS "deposit_settings" (
  "id" UUID NOT NULL,
  "client_id" UUID NOT NULL,
  "enabled" BOOLEAN NOT NULL DEFAULT false,
  "amount_cents" INTEGER NOT NULL DEFAULT 2000,
  "stripe_account_id" VARCHAR(100),
  "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updated_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "deposit_settings_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "deposit_settings_client_id_fkey" FOREIGN KEY ("client_id") REFERENCES "clients"("id") ON DELETE CASCADE ON UPDATE CASCADE
);
CREATE UNIQUE INDEX IF NOT EXISTS "deposit_settings_client_id_key" ON "deposit_settings"("client_id");

CREATE TABLE IF NOT EXISTS "booking_deposits" (
  "id" UUID NOT NULL,
  "client_id" UUID NOT NULL,
  "booking_id" UUID NOT NULL,
  "amount_cents" INTEGER NOT NULL,
  "stripe_account_id" VARCHAR(100) NOT NULL,
  "session_id" VARCHAR(255),
  "status" VARCHAR(20) NOT NULL DEFAULT 'pending',
  "sms_sent" BOOLEAN NOT NULL DEFAULT false,
  "paid_at" TIMESTAMP(3),
  "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updated_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "booking_deposits_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "booking_deposits_client_id_fkey" FOREIGN KEY ("client_id") REFERENCES "clients"("id") ON DELETE CASCADE ON UPDATE CASCADE,
  CONSTRAINT "booking_deposits_booking_id_fkey" FOREIGN KEY ("booking_id") REFERENCES "client_bookings"("id") ON DELETE CASCADE ON UPDATE CASCADE
);
CREATE UNIQUE INDEX IF NOT EXISTS "booking_deposits_booking_id_key" ON "booking_deposits"("booking_id");
CREATE INDEX IF NOT EXISTS "booking_deposits_client_id_idx" ON "booking_deposits"("client_id");
CREATE INDEX IF NOT EXISTS "booking_deposits_status_updated_at_idx" ON "booking_deposits"("status", "updated_at");

-- Politique RLS (inerte tant que TENANT_RLS n'est pas 'enforce', docs/RLS-RUNBOOK.md).
DO $$
DECLARE
  t text;
  rel regclass;
  expr text;
  tenant_tables text[] := ARRAY[
    'deposit_settings', 'booking_deposits'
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
