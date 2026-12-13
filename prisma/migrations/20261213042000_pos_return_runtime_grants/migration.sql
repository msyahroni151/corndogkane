DO $$ BEGIN
 IF EXISTS(SELECT 1 FROM pg_roles WHERE rolname='corndog_runtime') THEN
  GRANT UPDATE(quantity,total,"originalQuantity") ON sale_lines TO corndog_runtime;
  GRANT UPDATE(total,received,"refundedTotal") ON sale_transactions TO corndog_runtime;
 END IF;
END $$;
