-- Le réceptionniste écrit: widget de chat web et SMS dans les deux sens.
-- Additive: nouvelles tables seulement, tout éteint par défaut.

CREATE TABLE IF NOT EXISTS "chat_channel_settings" (
  "id" UUID NOT NULL,
  "client_id" UUID NOT NULL,
  "public_key" VARCHAR(64) NOT NULL,
  "widget_enabled" BOOLEAN NOT NULL DEFAULT false,
  "allowed_domains" TEXT[] DEFAULT ARRAY[]::TEXT[],
  "brand_color" VARCHAR(9),
  "sms_auto_reply_enabled" BOOLEAN NOT NULL DEFAULT false,
  "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updated_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "chat_channel_settings_pkey" PRIMARY KEY ("id")
);
CREATE UNIQUE INDEX IF NOT EXISTS "chat_channel_settings_client_id_key" ON "chat_channel_settings"("client_id");
CREATE UNIQUE INDEX IF NOT EXISTS "chat_channel_settings_public_key_key" ON "chat_channel_settings"("public_key");
ALTER TABLE "chat_channel_settings" ADD CONSTRAINT "chat_channel_settings_client_id_fkey"
  FOREIGN KEY ("client_id") REFERENCES "clients"("id") ON DELETE CASCADE ON UPDATE CASCADE;

CREATE TABLE IF NOT EXISTS "chat_conversations" (
  "id" UUID NOT NULL,
  "client_id" UUID NOT NULL,
  "channel" VARCHAR(20) NOT NULL,
  "visitor_id" VARCHAR(64),
  "phone" VARCHAR(50),
  "status" VARCHAR(20) NOT NULL DEFAULT 'open',
  "language" VARCHAR(5),
  "page_url" VARCHAR(500),
  "lead_activity_id" VARCHAR(64),
  "booking_id" VARCHAR(64),
  "message_count" INTEGER NOT NULL DEFAULT 0,
  "last_message_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "chat_conversations_pkey" PRIMARY KEY ("id")
);
CREATE INDEX IF NOT EXISTS "chat_conversations_client_id_last_message_at_idx" ON "chat_conversations"("client_id", "last_message_at");
CREATE INDEX IF NOT EXISTS "chat_conversations_client_id_channel_phone_idx" ON "chat_conversations"("client_id", "channel", "phone");
CREATE INDEX IF NOT EXISTS "chat_conversations_client_id_visitor_id_idx" ON "chat_conversations"("client_id", "visitor_id");
ALTER TABLE "chat_conversations" ADD CONSTRAINT "chat_conversations_client_id_fkey"
  FOREIGN KEY ("client_id") REFERENCES "clients"("id") ON DELETE CASCADE ON UPDATE CASCADE;

CREATE TABLE IF NOT EXISTS "chat_messages" (
  "id" UUID NOT NULL,
  "client_id" UUID NOT NULL,
  "conversation_id" UUID NOT NULL,
  "role" VARCHAR(20) NOT NULL,
  "content" TEXT NOT NULL,
  "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "chat_messages_pkey" PRIMARY KEY ("id")
);
CREATE INDEX IF NOT EXISTS "chat_messages_conversation_id_created_at_idx" ON "chat_messages"("conversation_id", "created_at");
ALTER TABLE "chat_messages" ADD CONSTRAINT "chat_messages_conversation_id_fkey"
  FOREIGN KEY ("conversation_id") REFERENCES "chat_conversations"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "chat_messages" ADD CONSTRAINT "chat_messages_client_id_fkey"
  FOREIGN KEY ("client_id") REFERENCES "clients"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- Isolation par locataire (même bloc que 20261205000000_tenant_rls_policies).
DO $$
DECLARE
  t text;
  rel regclass;
  expr text;
  tenant_tables text[] := ARRAY[
    'chat_channel_settings',
    'chat_conversations',
    'chat_messages'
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
