ALTER TABLE inventory_items ADD COLUMN "purchaseQuantityPerPack" DECIMAL(18,3),
 ADD COLUMN "purchaseInputUnit" VARCHAR(24);
ALTER TABLE inventory_items ADD CONSTRAINT inventory_purchase_packaging_check CHECK (
 ("purchaseQuantityPerPack" IS NULL AND "purchaseInputUnit" IS NULL) OR
 ("purchaseQuantityPerPack" IS NOT NULL AND "purchaseInputUnit" IS NOT NULL
  AND "purchaseQuantityPerPack">0 AND "purchaseQuantityPerPack"<=1000000)
);
