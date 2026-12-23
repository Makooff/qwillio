-- Récapitulatif du soir des présences (« quelqu'un n'est pas venu ? »).
-- Une ligne par client et par jour du commerce: l'index unique fait de la
-- création le verrou contre un second envoi.
CREATE TABLE IF NOT EXISTS "attendance_recaps" (
  "id" UUID NOT NULL,
  "client_id" UUID NOT NULL,
  "day" VARCHAR(10) NOT NULL,
  "bookings" INTEGER NOT NULL DEFAULT 0,
  "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "attendance_recaps_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "attendance_recaps_client_id_fkey" FOREIGN KEY ("client_id") REFERENCES "clients"("id") ON DELETE CASCADE ON UPDATE CASCADE
);

CREATE UNIQUE INDEX IF NOT EXISTS "attendance_recaps_client_id_day_key" ON "attendance_recaps"("client_id", "day");

-- Politique RLS (inerte tant que TENANT_RLS n'est pas 'enforce', docs/RLS-RUNBOOK.md).
DO $$
DECLARE
  t text;
  rel regclass;
  expr text;
  tenant_tables text[] := ARRAY[
    'attendance_recaps'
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
