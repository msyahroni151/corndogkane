CREATE TABLE "pos_expenses" (
 "id" TEXT PRIMARY KEY,
 "postingKey" VARCHAR(36) NOT NULL UNIQUE,
 "requestHash" VARCHAR(64) NOT NULL,
 "operationId" TEXT NOT NULL REFERENCES "outlet_operations"("id") ON DELETE RESTRICT ON UPDATE CASCADE,
 "description" VARCHAR(500) NOT NULL CHECK (length(trim("description")) BETWEEN 3 AND 500),
 "previousNotes" VARCHAR(1000),
 "amount" INTEGER NOT NULL CHECK ("amount" > 0 AND "amount" <= 1000000000),
 "photo" BYTEA NOT NULL CHECK (octet_length("photo") BETWEEN 128 AND 400000),
 "creatorName" VARCHAR(150) NOT NULL,
 "createdById" TEXT NOT NULL REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE,
 "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP
);
CREATE INDEX "pos_expenses_operationId_createdAt_idx" ON "pos_expenses"("operationId", "createdAt");
CREATE INDEX "pos_expenses_createdById_idx" ON "pos_expenses"("createdById");
ALTER TABLE "pos_expenses" ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON "pos_expenses" FROM PUBLIC;
DO $$ DECLARE r TEXT; BEGIN
 FOR r IN SELECT rolname FROM pg_roles WHERE rolname IN ('anon','authenticated') LOOP
  EXECUTE format('REVOKE ALL ON public.pos_expenses FROM %I',r);
 END LOOP;
 FOR r IN SELECT rolname FROM pg_roles WHERE rolname IN ('corndog_runtime','corndog_demo_app') LOOP
  EXECUTE format('GRANT SELECT, INSERT ON public.pos_expenses TO %I',r);
  EXECUTE format('CREATE POLICY %I ON public.pos_expenses FOR ALL TO %I USING (true) WITH CHECK (true)','server_'||r,r);
 END LOOP;
END $$;
