-- RLS Postgres en défense en profondeur : politiques posées, INERTES par construction.
-- Voir docs/RLS-RUNBOOK.md.
--
-- Pourquoi cette migration ne change rien en production :
--   1. ENABLE et jamais FORCE : le propriétaire des tables (le rôle qui migre et que
--      l'application utilise aujourd'hui) ignore la RLS sans FORCE.
--   2. La politique laisse TOUT passer pour tout rôle autre que `qwillio_app`
--      (premier terme du OR). Un rôle tiers non propriétaire (lecture analytique,
--      sauvegarde) garde donc exactement son accès d'avant. Seul `qwillio_app`,
--      qui n'existe pas encore et que le propriétaire crée à l'activation, est filtré.
--   3. Le paramètre client se lit avec NULLIF(..., '') : après un SET LOCAL, une même
--      connexion rend '' (et non NULL) au lieu de l'absence, et ''::uuid lèverait.
--
-- Idempotente et tolérante : une table absente, sans colonne client_id, ou qui
-- n'appartient pas au rôle qui migre est SAUTÉE avec un NOTICE au lieu de faire
-- échouer le déploiement (une migration en échec bloque tous les suivants).
--
-- Additive : aucune colonne, aucune donnée touchée. Retour arrière : nouvelle
-- migration qui fait DISABLE ROW LEVEL SECURITY puis DROP POLICY (runbook, §6).

DO $$
DECLARE
  t text;
  rel regclass;
  col_type text;
  tenant_match text;
  expr text;
  tenant_tables text[] := ARRAY[
    'payments',
    'sms_logs',
    'client_calls',
    'spam_numbers',
    'client_bookings',
    'client_analytics_daily',
    'call_transfers',
    'contract_acceptances',
    'contacts',
    'deals',
    'activities',
    'crm_integrations',
    'sync_logs',
    'sync_conflicts',
    'agent_subscriptions',
    'agent_marketing_configs',
    'agent_marketing_activities',
    'agent_reputation_configs',
    'agent_reputation_activities',
    'agent_scheduling_configs',
    'agent_scheduling_activities',
    'agent_support_configs',
    'agent_support_activities',
    'agent_crm_configs',
    'agent_crm_activities',
    'agent_document_configs',
    'agent_document_activities',
    'agent_local_seo_configs',
    'agent_local_seo_activities',
    'agent_lead_gen_configs',
    'agent_lead_gen_activities',
    'agent_analytics_configs',
    'agent_analytics_activities',
    'agent_email_configs',
    'agent_inventory',
    'agent_accounting',
    'agent_expenses',
    'agent_income',
    'agent_financial_reports',
    'agent_invoices',
    'agent_inventory_logs',
    'agent_reorder_requests',
    'agent_emails',
    'agency_clients',
    'client_phone_numbers',
    'phone_number_stock',
    'referrals',
    'affiliate_commissions',
    'caller_memories',
    'knowledge_gaps',
    'business_knowledge',
    'greeting_audio',
    'client_members',
    'client_invitations',
    'audit_logs',
    'webhook_endpoints',
    'webhook_deliveries'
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
