-- Crew self-service only. Approval authority remains a separate permission.
UPDATE "access_roles"
SET "permissions" =
  (CASE WHEN jsonb_typeof("permissions") = 'object' THEN "permissions" ELSE '{}'::jsonb END)
  || jsonb_build_object(
    'portal-karyawan', true,
    'portal-review', false,
    '_actions',
      (CASE WHEN jsonb_typeof("permissions"->'_actions') = 'object' THEN "permissions"->'_actions'
        ELSE COALESCE((SELECT jsonb_object_agg(entry.key, jsonb_build_array('view','create','edit','delete','export','approve'))
          FROM jsonb_each("permissions") AS entry WHERE entry.value = 'true'::jsonb), '{}'::jsonb) END)
      || jsonb_build_object('portal-karyawan', jsonb_build_array('view','create','delete'), 'portal-review', '[]'::jsonb)
  ),
  "updatedAt" = CURRENT_TIMESTAMP
WHERE "id" IN ('ROLE-CREW-OUTLET', 'ROLE-GUDANG') AND "systemKey" IS NULL;
