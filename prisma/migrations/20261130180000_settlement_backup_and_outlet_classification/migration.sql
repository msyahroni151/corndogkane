-- Keep payment events available to the private backup role only.
DO $$ DECLARE r TEXT; BEGIN
 FOR r IN SELECT rolname FROM pg_roles WHERE rolname IN ('anon','authenticated') LOOP
  EXECUTE format('REVOKE ALL ON public.manual_settlement_payments FROM %I',r);
 END LOOP;
 IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname='corndog_backup') THEN
  GRANT SELECT ON public.manual_settlement_payments TO corndog_backup;
  CREATE POLICY corndog_backup_select ON public.manual_settlement_payments
   FOR SELECT TO corndog_backup USING (true);
 END IF;
END $$;

-- Only active outlets receive a classification; all remaining active outlets are internal.
UPDATE public.outlets SET "ownershipType"=NULL WHERE NOT active AND "ownershipType" IS NOT NULL;
UPDATE public.outlets SET "ownershipType"='INTERNAL' WHERE active AND "ownershipType" IS NULL;
