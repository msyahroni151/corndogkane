ALTER TABLE "portal_captures"
  ALTER COLUMN "facePhoto" DROP NOT NULL,
  ALTER COLUMN "distance" DROP NOT NULL,
  ADD COLUMN "method" TEXT NOT NULL DEFAULT 'FACE',
  ADD COLUMN "latitude" DOUBLE PRECISION,
  ADD COLUMN "longitude" DOUBLE PRECISION,
  ADD COLUMN "locationAccuracy" DOUBLE PRECISION;
ALTER TABLE "portal_captures" ADD CONSTRAINT "portal_capture_photo_location" CHECK (
  "method" IN ('FACE', 'PHOTO') AND
  ("method" <> 'PHOTO' OR (
    "latitude" IS NOT NULL AND "latitude" BETWEEN -90 AND 90 AND
    "longitude" IS NOT NULL AND "longitude" BETWEEN -180 AND 180 AND
    "locationAccuracy" IS NOT NULL AND "locationAccuracy" >= 0
  ))
);
