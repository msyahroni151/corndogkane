ALTER TABLE "inventory_items" DROP CONSTRAINT "inventory_item_kind_check";
ALTER TABLE "inventory_items" ADD CONSTRAINT "inventory_item_kind_check"
  CHECK (kind IN ('RAW','PRODUCT','SUB','FINISHED','OUTLET'));
ALTER TABLE "inventory_items" ADD CONSTRAINT "inventory_outlet_mapping_check"
  CHECK ("warehouseItemId" IS NULL OR (kind = 'OUTLET' AND "warehouseItemId" <> id));
