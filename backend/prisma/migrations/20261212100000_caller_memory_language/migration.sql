-- Additive: the language a caller last spoke (fr | nl | en), written at the end
-- of each voice-core call. Nullable, no default: unknown stays unknown.
ALTER TABLE "caller_memories" ADD COLUMN IF NOT EXISTS "language" VARCHAR(5);
