-- Existing decisions remain attendance verification, never retroactive fine waivers.
ALTER TABLE "portal_captures"
 ADD COLUMN "reviewPurpose" VARCHAR(16) NOT NULL DEFAULT 'ATTENDANCE',
 ADD COLUMN "lateEvidence" BYTEA,
 ADD COLUMN "lateEvidenceName" VARCHAR(150),
 ADD COLUMN "lateEvidenceMime" VARCHAR(64);
