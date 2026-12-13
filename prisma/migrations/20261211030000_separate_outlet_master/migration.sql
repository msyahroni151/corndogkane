-- Outlet catalog rows use kind OUTLET and distinct IDs. Existing warehouse rows,
-- balances, shipment lines and history remain unchanged. No automatic catalog copy.
ALTER TABLE "inventory_items" ADD COLUMN "warehouseItemId" TEXT;
CREATE INDEX "inventory_items_warehouseItemId_idx" ON "inventory_items"("warehouseItemId");
ALTER TABLE "inventory_items" ADD CONSTRAINT "inventory_items_warehouseItemId_fkey"
  FOREIGN KEY ("warehouseItemId") REFERENCES "inventory_items"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
