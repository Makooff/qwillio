-- Multi-sites (offre Enterprise, « Multi-sites & numéros multiples »), 12/12/2026.
-- ADDITIF uniquement: une table neuve, trois colonnes NULLABLES, des index et des
-- clés étrangères ON DELETE SET NULL. Aucune ligne existante n'est réécrite: un
-- client sans site garde exactement le comportement d'avant (location_id nul).
-- Retour arrière: nouvelle migration qui retire les colonnes puis la table.

CREATE TABLE IF NOT EXISTS "client_locations" (
    "id" UUID NOT NULL,
    "client_id" UUID NOT NULL,
    "name" VARCHAR(120) NOT NULL,
    "address" VARCHAR(500),
    "timezone" VARCHAR(64),
    "week_hours" JSONB,
    "transfer_number" VARCHAR(50),
    "forwarding_type" VARCHAR(50),
    "is_active" BOOLEAN NOT NULL DEFAULT true,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "client_locations_pkey" PRIMARY KEY ("id")
);
CREATE INDEX IF NOT EXISTS "client_locations_client_id_idx" ON "client_locations"("client_id");
ALTER TABLE "client_locations" ADD CONSTRAINT "client_locations_client_id_fkey"
  FOREIGN KEY ("client_id") REFERENCES "clients"("id") ON DELETE CASCADE ON UPDATE CASCADE;

ALTER TABLE "client_phone_numbers" ADD COLUMN IF NOT EXISTS "location_id" UUID;
ALTER TABLE "client_bookings" ADD COLUMN IF NOT EXISTS "location_id" UUID;
ALTER TABLE "client_calls" ADD COLUMN IF NOT EXISTS "location_id" UUID;

CREATE INDEX IF NOT EXISTS "client_phone_numbers_location_id_idx" ON "client_phone_numbers"("location_id");
CREATE INDEX IF NOT EXISTS "client_bookings_client_id_location_id_idx" ON "client_bookings"("client_id", "location_id");
CREATE INDEX IF NOT EXISTS "client_calls_client_id_location_id_created_at_idx" ON "client_calls"("client_id", "location_id", "created_at");

ALTER TABLE "client_phone_numbers" ADD CONSTRAINT "client_phone_numbers_location_id_fkey"
  FOREIGN KEY ("location_id") REFERENCES "client_locations"("id") ON DELETE SET NULL ON UPDATE CASCADE;
ALTER TABLE "client_bookings" ADD CONSTRAINT "client_bookings_location_id_fkey"
  FOREIGN KEY ("location_id") REFERENCES "client_locations"("id") ON DELETE SET NULL ON UPDATE CASCADE;
ALTER TABLE "client_calls" ADD CONSTRAINT "client_calls_location_id_fkey"
  FOREIGN KEY ("location_id") REFERENCES "client_locations"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- RLS: la nouvelle table de locataire reçoit la MÊME politique inerte que
-- 20261205000000_tenant_rls_policies (ENABLE sans FORCE, filtre seulement le
-- rôle qwillio_app). Même boucle, réduite à cette table. Voir docs/RLS-RUNBOOK.md.
DO $$
DECLARE
  t text;
  rel regclass;
  col_type text;
  tenant_match text;
  expr text;
  tenant_tables text[] := ARRAY[
    'client_locations'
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

    SELECT data_type INTO col_type
    FROM information_schema.columns
    WHERE table_schema = current_schema() AND table_name = t AND column_name = 'client_id';
    IF col_type IS NULL THEN
      RAISE NOTICE 'tenant_rls: table % sans colonne client_id, ignorée', t;
      CONTINUE;
    END IF;

    -- uuid : on compare au paramètre casté, ce qui garde l'index sur client_id.
    -- L'application ne pose qu'un uuid validé ou '' (NULL après NULLIF).
    IF col_type = 'uuid' THEN
      tenant_match := 'client_id = NULLIF(current_setting(''app.client_id'', true), '''')::uuid';
    ELSE
      tenant_match := 'client_id::text = NULLIF(current_setting(''app.client_id'', true), '''')';
    END IF;

    expr := format(
      '(current_user <> %L OR current_setting(''app.rls_bypass'', true) = ''on'' OR %s)',
      'qwillio_app', tenant_match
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
