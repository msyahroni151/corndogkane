-- Keep QRIS images included in existing restricted database backups.
DO $$ BEGIN
 IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname='corndog_backup') THEN
  GRANT SELECT ON public.outlet_qris TO corndog_backup;
  CREATE POLICY corndog_backup_select ON public.outlet_qris FOR SELECT TO corndog_backup USING (true);
 END IF;
END $$;
