-- Additive Phase 04 UAT Migration: Patient profile fields + Staff activation tokens
ALTER TABLE "staff"
  ADD COLUMN IF NOT EXISTS "invite_status" VARCHAR(32) NOT NULL DEFAULT 'ACTIVE';

ALTER TABLE "patients"
  ADD COLUMN IF NOT EXISTS "address" VARCHAR(255),
  ADD COLUMN IF NOT EXISTS "emergency_contact_phone" VARCHAR(32),
  ADD COLUMN IF NOT EXISTS "emergency_contact_relation" VARCHAR(64);

CREATE TABLE IF NOT EXISTS "staff_activation_tokens" (
  "id" UUID NOT NULL DEFAULT gen_random_uuid(),
  "user_id" UUID NOT NULL,
  "token_hash" VARCHAR(128) NOT NULL,
  "expires_at" TIMESTAMPTZ(6) NOT NULL,
  "used_at" TIMESTAMPTZ(6),
  "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "staff_activation_tokens_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "staff_activation_tokens_token_hash_key" UNIQUE ("token_hash"),
  CONSTRAINT "staff_activation_tokens_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE
);

CREATE INDEX IF NOT EXISTS "staff_activation_tokens_user_id_used_at_idx"
  ON "staff_activation_tokens"("user_id", "used_at");
