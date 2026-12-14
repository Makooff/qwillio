-- Trois SMS automatiques de plus : rappel de retour, créneau libéré, relance
-- d'appel sans rendez-vous. Tous éteints par défaut : un SMS non sollicité ne
-- part que si le commerce l'a allumé.
ALTER TABLE "sms_automation_settings"
  ADD COLUMN "recall_enabled" BOOLEAN NOT NULL DEFAULT false,
  ADD COLUMN "recall_weeks" INTEGER,
  ADD COLUMN "slot_offers_enabled" BOOLEAN NOT NULL DEFAULT false,
  ADD COLUMN "follow_up_enabled" BOOLEAN NOT NULL DEFAULT false;

-- Pas de DEFAULT sur l'id : Prisma génère l'UUID (voir knowledge_gaps).
CREATE TABLE "automation_sends" (
  "id" UUID NOT NULL,
  "client_id" UUID NOT NULL,
  "kind" VARCHAR(20) NOT NULL,
  "ref_id" VARCHAR(64) NOT NULL,
  "phone" VARCHAR(50) NOT NULL,
  "status" VARCHAR(20) NOT NULL DEFAULT 'pending',
  "sent_at" TIMESTAMP(3),
  "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "automation_sends_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "automation_sends_client_id_fkey" FOREIGN KEY ("client_id") REFERENCES "clients"("id") ON DELETE CASCADE ON UPDATE CASCADE
);

CREATE UNIQUE INDEX "automation_sends_client_id_kind_ref_id_phone_key" ON "automation_sends"("client_id", "kind", "ref_id", "phone");
CREATE INDEX "automation_sends_client_id_kind_phone_created_at_idx" ON "automation_sends"("client_id", "kind", "phone", "created_at");
-- Politique RLS (inerte tant que TENANT_RLS n'est pas 'enforce', docs/RLS-RUNBOOK.md).
DO $$
DECLARE
  t text;
  rel regclass;
  expr text;
  tenant_tables text[] := ARRAY[
    'automation_sends'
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
