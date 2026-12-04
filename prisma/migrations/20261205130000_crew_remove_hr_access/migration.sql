-- Crew and leaders use personal Portal pages, not the company-wide HR module.
UPDATE "access_roles"
SET "permissions" = "permissions" || jsonb_build_object(
  'dashboard', false, 'karyawan', false, 'jadwal', false, 'absensi', false,
  '_actions', COALESCE("permissions"->'_actions', '{}'::jsonb)
    || jsonb_build_object('dashboard', '[]'::jsonb, 'karyawan', '[]'::jsonb, 'jadwal', '[]'::jsonb, 'absensi', '[]'::jsonb)
), "updatedAt" = CURRENT_TIMESTAMP
WHERE "systemKey" IS NULL AND (
  "id" IN ('ROLE-CREW-OUTLET', 'ROLE-GUDANG', 'ROLE-LEADER-CREW', 'ROLE-LEADER-GUDANG')
  OR regexp_replace(upper("name"), '[^A-Z0-9]', '', 'g') IN ('CREWOUTLET', 'CREWGUDANG', 'LEADERCREW', 'LEADEROUTLET', 'LEADERGUDANG')
);
