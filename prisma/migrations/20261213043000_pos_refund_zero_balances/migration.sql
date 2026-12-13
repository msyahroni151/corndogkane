ALTER TABLE sale_transactions DROP CONSTRAINT sale_transaction_values_check;
ALTER TABLE sale_transactions ADD CONSTRAINT sale_transaction_values_check CHECK (
 total>=0 AND total<=1000000000 AND received>=total AND ("costTotal" IS NULL OR "costTotal">=0)
 AND source IN ('POS','MANUAL_ADD') AND method IN ('TUNAI','QRIS','GoFood','Grab Food','Shopee Food')
 AND (method='TUNAI' OR received=total) AND (total>0 OR "refundedTotal">0)
);
ALTER TABLE sale_lines DROP CONSTRAINT sale_line_values_check;
ALTER TABLE sale_lines ADD CONSTRAINT sale_line_values_check CHECK (
 quantity BETWEEN 0 AND 100 AND "unitPrice">0 AND total::bigint="unitPrice"::bigint*quantity
 AND ("originalQuantity" IS NULL OR "originalQuantity" BETWEEN 1 AND 100 AND quantity<="originalQuantity")
 AND (quantity>0 OR "originalQuantity" IS NOT NULL)
 AND (("stockApplied"=true AND "pendingReason" IS NULL) OR ("stockApplied"=false AND "pendingReason" IN ('NO_RECIPE','BACKDATED','NOT_TRACKED')))
);
