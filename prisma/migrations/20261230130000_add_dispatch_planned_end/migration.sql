-- Backward compatible: existing rows are backfilled and the default covers inserts that omit the column.
ALTER TABLE "Dispatch" ADD COLUMN "plannedEnd" TIMESTAMP(3);

UPDATE "Dispatch" SET "plannedEnd" = "date" + INTERVAL '2 hours';

ALTER TABLE "Dispatch"
  ALTER COLUMN "plannedEnd" SET DEFAULT (CURRENT_TIMESTAMP + INTERVAL '2 hours'),
  ALTER COLUMN "plannedEnd" SET NOT NULL;

CREATE INDEX "Dispatch_driverId_date_idx" ON "Dispatch"("driverId", "date");

CREATE INDEX "Dispatch_vehicleId_date_idx" ON "Dispatch"("vehicleId", "date");
