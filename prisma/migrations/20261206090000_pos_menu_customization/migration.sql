-- Keep per-piece menu choices separate, including two orders of the same product.
ALTER TABLE "sale_lines" ADD COLUMN "customization" JSONB;
DROP INDEX "sale_lines_saleId_productId_key";
CREATE INDEX "sale_lines_saleId_productId_idx" ON "sale_lines"("saleId", "productId");
