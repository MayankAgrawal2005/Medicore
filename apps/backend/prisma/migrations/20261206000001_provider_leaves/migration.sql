CREATE TABLE IF NOT EXISTS "provider_leaves" (
    "id" UUID NOT NULL,
    "provider_id" UUID NOT NULL,
    "leave_date" VARCHAR(10) NOT NULL,
    "reason" VARCHAR(255),
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "provider_leaves_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX IF NOT EXISTS "provider_leaves_provider_id_leave_date_key" ON "provider_leaves"("provider_id", "leave_date");
CREATE INDEX IF NOT EXISTS "provider_leaves_provider_id_leave_date_idx" ON "provider_leaves"("provider_id", "leave_date");

DO $$ BEGIN
    ALTER TABLE "provider_leaves" ADD CONSTRAINT "provider_leaves_provider_id_fkey"
    FOREIGN KEY ("provider_id") REFERENCES "providers"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
EXCEPTION
    WHEN duplicate_object THEN null;
END $$;

ALTER TABLE "provider_leaves" ENABLE ROW LEVEL SECURITY;
