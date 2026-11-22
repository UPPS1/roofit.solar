-- CC-9: the AI-corrected layout, and customer photos on the building step (before a request).
ALTER TABLE "roof_refinements" ADD COLUMN "refinedLayout" JSONB;

ALTER TABLE "roof_photos" ALTER COLUMN "requestId" DROP NOT NULL;
ALTER TABLE "roof_photos" ADD COLUMN "buildingId" TEXT;

-- CreateIndex
CREATE INDEX "roof_photos_buildingId_createdAt_idx" ON "roof_photos"("buildingId", "createdAt");
