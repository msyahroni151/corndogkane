-- Buyer returns are served through authenticated application actions, not the public Data API.
DO $$
DECLARE api_role TEXT;
BEGIN
 FOREACH api_role IN ARRAY ARRAY['anon','authenticated','service_role'] LOOP
  IF EXISTS(SELECT 1 FROM pg_roles WHERE rolname=api_role) THEN
   EXECUTE format('REVOKE ALL ON sale_returns,sale_return_lines FROM %I',api_role);
   EXECUTE format('REVOKE ALL ON FUNCTION apply_pos_return_lines(TEXT,TEXT,TEXT) FROM %I',api_role);
  END IF;
 END LOOP;
END $$;
