-- Crew/leader share Crew Outlet. Supervisor receives cashier access for assigned backup shifts.
INSERT INTO "access_roles" ("id", "name", "description", "permissions", "updatedAt")
SELECT 'ROLE-SUPERVISOR', 'Supervisor', 'POS Kasir untuk supervisor yang mendapat penugasan backup outlet.', '{}'::jsonb, CURRENT_TIMESTAMP
WHERE NOT EXISTS (
  SELECT 1 FROM "access_roles" WHERE "id" = 'ROLE-SUPERVISOR'
    OR regexp_replace(upper("name"), '[^A-Z0-9]', '', 'g') IN ('SPV', 'SUPERVISOR', 'AREASUPERVISOR')
);
UPDATE "access_roles"
SET "permissions" = "permissions" || jsonb_build_object(
  'pos', true,
  '_actions',
    (CASE WHEN jsonb_typeof("permissions"->'_actions') = 'object' THEN "permissions"->'_actions'
      ELSE COALESCE((SELECT jsonb_object_agg(entry.key, jsonb_build_array('view','create','edit','delete','export','approve'))
        FROM jsonb_each("permissions") AS entry WHERE entry.value = 'true'::jsonb), '{}'::jsonb) END)
    || jsonb_build_object('pos', jsonb_build_array('view','create'))
), "updatedAt" = CURRENT_TIMESTAMP
WHERE "systemKey" IS NULL AND (
  "id" IN ('ROLE-CREW-OUTLET', 'ROLE-SUPERVISOR')
  OR regexp_replace(upper("name"), '[^A-Z0-9]', '', 'g') IN ('SPV', 'SUPERVISOR', 'AREASUPERVISOR')
);
