-- Additive: le pouls du worker qwillio-voice-core (une ligne par worker).
CREATE TABLE IF NOT EXISTS "voice_core_heartbeats" (
    "worker_id" VARCHAR(128) NOT NULL,
    "agent_name" VARCHAR(128),
    "version" VARCHAR(64),
    "region" VARCHAR(64),
    "active_calls" INTEGER,
    "last_seen_at" TIMESTAMP(3) NOT NULL,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "voice_core_heartbeats_pkey" PRIMARY KEY ("worker_id")
);
