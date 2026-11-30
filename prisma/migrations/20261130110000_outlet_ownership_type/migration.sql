ALTER TABLE "outlets" ADD COLUMN "ownershipType" VARCHAR(16);
ALTER TABLE "outlets" ADD CONSTRAINT "outlets_ownership_type_check"
  CHECK ("ownershipType" IS NULL OR "ownershipType" IN ('INTERNAL', 'EXTERNAL', 'INVESTOR'));

-- Classifications explicitly supplied by the business owner. Unknown outlets stay unassigned.
UPDATE "outlets" SET "ownershipType" = CASE
  WHEN regexp_replace(upper("name"), '[^A-Z0-9]', '', 'g') IN ('ANTAPANI','CIWASTRA','PSM','MARGAHAYU','KLININGAN','CIPADUNG','BALONGGEDE','CIPAMOKOLAN','GERLONG','KERKOF','PESANTREN','PERMANA','BUDI') THEN 'INTERNAL'
  WHEN regexp_replace(upper("name"), '[^A-Z0-9]', '', 'g') IN ('STTTELKOM','PAHLAWAN','CIKUTRA','CIGEDING','CIGENDING','CISARANTEN','GEMPOL') THEN 'EXTERNAL'
  WHEN regexp_replace(upper("name"), '[^A-Z0-9]', '', 'g') IN ('CIJERAH','MARGACINTA','KALIPAHAPO','SD SERANG','SDSERANG') THEN 'INVESTOR'
  ELSE NULL END
WHERE "ownershipType" IS NULL;
