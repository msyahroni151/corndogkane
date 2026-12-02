-- HR can provision crew records and login accounts; server policy constrains the targets.
UPDATE public.access_roles SET permissions = coalesce(permissions,'{}'::jsonb) || jsonb_build_object(
 'karyawan',true,'role',true,'_actions',coalesce(permissions->'_actions','{}'::jsonb) || jsonb_build_object(
 'karyawan',(SELECT jsonb_agg(DISTINCT v) FROM jsonb_array_elements_text(coalesce(permissions->'_actions'->'karyawan',CASE WHEN permissions->>'karyawan'='true' AND permissions->'_actions' IS NULL THEN '["view","create","edit","delete","export","approve"]'::jsonb ELSE '[]'::jsonb END) || '["view","create"]'::jsonb) v),
 'role',(SELECT jsonb_agg(DISTINCT v) FROM jsonb_array_elements_text(coalesce(permissions->'_actions'->'role',CASE WHEN permissions->>'role'='true' AND permissions->'_actions' IS NULL THEN '["view","create","edit","delete","export","approve"]'::jsonb ELSE '[]'::jsonb END) || '["view","create"]'::jsonb) v)
 )),"updatedAt"=CURRENT_TIMESTAMP WHERE id='ROLE-HR' AND "systemKey" IS NULL;
