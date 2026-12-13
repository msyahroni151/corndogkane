ALTER TABLE "sale_transactions" ADD COLUMN "orderNumber" TEXT,
  ADD COLUMN "refundedTotal" INTEGER NOT NULL DEFAULT 0;
ALTER TABLE "sale_lines" ADD COLUMN "originalQuantity" INTEGER;
WITH numbered AS (
  SELECT id, ROW_NUMBER() OVER (ORDER BY "createdAt", id) AS n FROM "sale_transactions"
)
UPDATE "sale_transactions" s SET "orderNumber"='PSN-' || LPAD(n.n::text,GREATEST(5,LENGTH(n.n::text)),'0')
FROM numbered n WHERE n.id=s.id;
CREATE UNIQUE INDEX "sale_transactions_orderNumber_key" ON "sale_transactions"("orderNumber");
INSERT INTO "sequence_counters"(name,value)
SELECT 'sale-order',COUNT(*)::integer FROM "sale_transactions"
ON CONFLICT(name) DO UPDATE SET value=GREATEST(sequence_counters.value,EXCLUDED.value);
CREATE TABLE "sale_returns" (
 "id" TEXT PRIMARY KEY,"requestKey" TEXT NOT NULL UNIQUE,"requestHash" TEXT NOT NULL,
 "saleId" TEXT NOT NULL REFERENCES "sale_transactions"(id) ON DELETE RESTRICT ON UPDATE CASCADE,
 "status" TEXT NOT NULL DEFAULT 'PENDING',"reason" VARCHAR(2000) NOT NULL,"amount" INTEGER NOT NULL CHECK("amount">0),
 "requestedById" TEXT NOT NULL REFERENCES "users"(id) ON DELETE RESTRICT ON UPDATE CASCADE,
 "reviewedById" TEXT REFERENCES "users"(id) ON DELETE RESTRICT ON UPDATE CASCADE,
 "decisionNotes" VARCHAR(2000),"createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,"reviewedAt" TIMESTAMP(3),
 CONSTRAINT "sale_returns_status_check" CHECK(status IN ('PENDING','APPROVED','REJECTED'))
);
CREATE INDEX "sale_returns_saleId_status_idx" ON "sale_returns"("saleId",status);
CREATE INDEX "sale_returns_status_createdAt_idx" ON "sale_returns"(status,"createdAt");
CREATE TABLE "sale_return_lines" (
 "id" TEXT PRIMARY KEY,"returnId" TEXT NOT NULL REFERENCES "sale_returns"(id) ON DELETE RESTRICT ON UPDATE CASCADE,
 "saleLineId" TEXT NOT NULL REFERENCES "sale_lines"(id) ON DELETE RESTRICT ON UPDATE CASCADE,
 "productName" TEXT NOT NULL,"quantity" INTEGER NOT NULL CHECK(quantity>0),"unitPrice" INTEGER NOT NULL CHECK("unitPrice">=0),
 "amount" INTEGER NOT NULL CHECK(amount>=0),UNIQUE("returnId","saleLineId")
);
CREATE INDEX "sale_return_lines_saleLineId_idx" ON "sale_return_lines"("saleLineId");
ALTER TABLE "sale_transactions" ADD CONSTRAINT "sale_transactions_refund_check" CHECK("refundedTotal">=0 AND total>=0);
-- Runtime grants are limited to the same application runtime role, when present.
DO $$ BEGIN
 IF EXISTS(SELECT 1 FROM pg_roles WHERE rolname='corndog_runtime') THEN
  GRANT SELECT,INSERT,UPDATE ON "sale_returns","sale_return_lines" TO corndog_runtime;
 END IF;
END $$;
