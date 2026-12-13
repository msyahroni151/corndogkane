-- Only the private application runtime may insert new request lines. Public
-- anon/authenticated roles receive no new access. Business authorization is
-- checked by manageOutletStock before the transaction.
DO $$ BEGIN
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'corndog_runtime') THEN
    GRANT INSERT ON public.outlet_stock_order_lines TO corndog_runtime;
    CREATE POLICY outlet_master_request_insert ON public.outlet_stock_order_lines
      FOR INSERT TO corndog_runtime WITH CHECK (
        EXISTS (SELECT 1 FROM public.outlet_stock_orders o
          WHERE o.id = "orderId" AND o.status = 'REQUESTED')
        AND EXISTS (SELECT 1 FROM public.inventory_items i
          WHERE i.id = "itemId" AND i.kind = 'OUTLET' AND i.active
            AND i."warehouseItemId" IS NOT NULL AND i."baseUnit" = unit)
      );
  END IF;
END $$;
