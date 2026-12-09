ALTER TABLE "outlet_operations"
  ADD COLUMN "isOpening" BOOLEAN NOT NULL DEFAULT false,
  ADD COLUMN "openingCrewId" TEXT,
  ADD COLUMN "openingCrewName" TEXT;

ALTER TABLE "outlet_operations" ADD CONSTRAINT "outlet_operations_openingCrewId_fkey"
  FOREIGN KEY ("openingCrewId") REFERENCES "employees"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

ALTER TABLE "outlet_operations" ADD CONSTRAINT "outlet_operations_opening_crew_check"
  CHECK (("isOpening" AND "openingCrewId" IS NOT NULL AND "openingCrewId" <> "crewId")
    OR (NOT "isOpening" AND "openingCrewId" IS NULL AND "openingCrewName" IS NULL));

CREATE INDEX "outlet_operations_openingCrewId_idx" ON "outlet_operations"("openingCrewId");
