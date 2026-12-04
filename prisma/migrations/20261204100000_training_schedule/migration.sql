ALTER TABLE employees ADD COLUMN "isTrainee" BOOLEAN NOT NULL DEFAULT false;
ALTER TABLE schedules ADD COLUMN "trainingMode" VARCHAR(20), ADD COLUMN "trainingLeaderId" TEXT;
ALTER TABLE schedules ADD CONSTRAINT "schedules_trainingLeaderId_fkey" FOREIGN KEY ("trainingLeaderId") REFERENCES employees(id) ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE schedules ADD CONSTRAINT "schedules_training_mode_check" CHECK (
  ("trainingMode" IS NULL AND "trainingLeaderId" IS NULL) OR
  ("trainingMode" IS NOT NULL AND (
    ("trainingMode" = 'INDEPENDENT' AND "trainingLeaderId" IS NULL) OR
    ("trainingMode" = 'WITH_LEADER' AND "trainingLeaderId" IS NOT NULL)
  ))
);
CREATE INDEX "schedules_trainingLeaderId_date_idx" ON schedules("trainingLeaderId", date);
