CREATE TABLE "outlet_qris" (
  "outletId" TEXT PRIMARY KEY REFERENCES "outlets"("id") ON DELETE CASCADE ON UPDATE CASCADE,
  "image" BYTEA NOT NULL CHECK (octet_length("image") BETWEEN 1 AND 500000),
  "updatedAt" TIMESTAMP(3) NOT NULL
);
ALTER TABLE "outlet_qris" ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON "outlet_qris" FROM PUBLIC;
DO $$ DECLARE r TEXT; BEGIN
 FOR r IN SELECT rolname FROM pg_roles WHERE rolname IN ('anon','authenticated') LOOP
  EXECUTE format('REVOKE ALL ON public.outlet_qris FROM %I',r);
 END LOOP;
 FOR r IN SELECT rolname FROM pg_roles WHERE rolname IN ('corndog_runtime','corndog_demo_app') LOOP
  EXECUTE format('GRANT SELECT, INSERT, UPDATE, DELETE ON public.outlet_qris TO %I',r);
  EXECUTE format('CREATE POLICY %I ON public.outlet_qris FOR ALL TO %I USING (true) WITH CHECK (true)','server_'||r,r);
 END LOOP;
END $$;
