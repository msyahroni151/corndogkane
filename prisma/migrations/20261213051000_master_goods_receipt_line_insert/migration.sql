-- Only the server runtime may append receipt lines, using a configured warehouse master.
DO $$ BEGIN
 IF EXISTS(SELECT 1 FROM pg_roles WHERE rolname='corndog_runtime') THEN
  GRANT INSERT ON goods_receipt_lines TO corndog_runtime;
  CREATE POLICY goods_receipt_lines_master_insert ON goods_receipt_lines FOR INSERT TO corndog_runtime
  WITH CHECK(
   EXISTS(SELECT 1 FROM goods_receipts r JOIN users u ON u.id=r."createdById"
     WHERE r.id=goods_receipt_lines."receiptId" AND u.active)
   AND EXISTS(SELECT 1 FROM inventory_items i
     WHERE i.id=goods_receipt_lines."itemId" AND i.active AND i.kind IN ('RAW','SUB','FINISHED')
     AND i."purchaseQuantityPerPack"=goods_receipt_lines."quantityPerPack"
     AND i."purchaseInputUnit"=goods_receipt_lines."inputUnit"
     AND i."packagingUnit"=goods_receipt_lines."packagingUnit"
     AND i."baseUnit"=goods_receipt_lines."baseUnit"
     AND abs(goods_receipt_lines.quantity-round(goods_receipt_lines."packCount"*i."purchaseQuantityPerPack"*
       CASE WHEN i."purchaseInputUnit" IN ('KG','LITER') THEN 1000 ELSE 1 END,3))<=0.001)
  );
 END IF;
END $$;
