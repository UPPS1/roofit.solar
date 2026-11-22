-- CC-8: AI reviews on the building step, before a request exists.
ALTER TABLE "roof_refinements" ALTER COLUMN "requestId" DROP NOT NULL;
ALTER TABLE "roof_refinements" ALTER COLUMN "measurementId" DROP NOT NULL;
ALTER TABLE "roof_refinements" ADD COLUMN "buildingId" TEXT;

-- CreateIndex
CREATE INDEX "roof_refinements_buildingId_createdAt_idx" ON "roof_refinements"("buildingId", "createdAt");
