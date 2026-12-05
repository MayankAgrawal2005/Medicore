-- AlterTable
ALTER TABLE "lab_orders" ADD COLUMN     "assigned_to_staff_id" UUID;

-- AlterTable
ALTER TABLE "lab_results" ADD COLUMN     "published_at" TIMESTAMPTZ(6),
ADD COLUMN     "verified_at" TIMESTAMPTZ(6),
ADD COLUMN     "verified_by_staff_id" UUID;

-- AlterTable
ALTER TABLE "notifications" ADD COLUMN     "read_at" TIMESTAMPTZ(6);

-- AlterTable
ALTER TABLE "prescription_items" ADD COLUMN     "quantity" INTEGER,
ADD COLUMN     "route" VARCHAR(64);

-- AlterTable
ALTER TABLE "waitlists" ADD COLUMN     "offer_expires_at" TIMESTAMPTZ(6);

-- CreateTable
CREATE TABLE "idempotency_records" (
    "id" UUID NOT NULL,
    "actor_user_id" UUID NOT NULL,
    "operation" VARCHAR(80) NOT NULL,
    "idempotency_key" VARCHAR(128) NOT NULL,
    "request_hash" VARCHAR(128) NOT NULL,
    "status_code" INTEGER NOT NULL,
    "response_body" JSONB NOT NULL,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "expires_at" TIMESTAMPTZ(6) NOT NULL,

    CONSTRAINT "idempotency_records_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "idempotency_records_expires_at_idx" ON "idempotency_records"("expires_at");

-- CreateIndex
CREATE UNIQUE INDEX "idempotency_records_actor_user_id_operation_idempotency_key_key" ON "idempotency_records"("actor_user_id", "operation", "idempotency_key");

-- CreateIndex
CREATE INDEX "lab_orders_assigned_to_staff_id_status_idx" ON "lab_orders"("assigned_to_staff_id", "status");

-- AddForeignKey
ALTER TABLE "lab_orders" ADD CONSTRAINT "lab_orders_assigned_to_staff_id_fkey" FOREIGN KEY ("assigned_to_staff_id") REFERENCES "staff"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "lab_results" ADD CONSTRAINT "lab_results_verified_by_staff_id_fkey" FOREIGN KEY ("verified_by_staff_id") REFERENCES "staff"("id") ON DELETE RESTRICT ON UPDATE CASCADE;


-- Restrict Supabase Data API (PostgREST) roles from accessing idempotency_records
DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'anon') THEN
    REVOKE ALL ON TABLE "idempotency_records" FROM anon;
  END IF;
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'authenticated') THEN
    REVOKE ALL ON TABLE "idempotency_records" FROM authenticated;
  END IF;
END
$$;
