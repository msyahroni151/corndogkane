-- The application can revise automatic reviews through recap synchronization.
-- Manually approved reviews and payment events remain immutable.
DO $$ DECLARE r TEXT; BEGIN
 FOR r IN SELECT rolname FROM pg_roles WHERE rolname IN ('corndog_runtime','corndog_demo_app') LOOP
  EXECUTE format('GRANT UPDATE ("employeeId","employeeName","outletName",date,"expectedCash","receivedCash",amount,"sourceVersion",status) ON public.settlement_reviews TO %I',r);
  EXECUTE format('CREATE POLICY %I ON public.settlement_reviews FOR UPDATE TO %I USING (automatic AND status=''APPROVED'') WITH CHECK (automatic AND status=''APPROVED'')', 'automatic_review_update_'||r,r);
 END LOOP;
END $$;
