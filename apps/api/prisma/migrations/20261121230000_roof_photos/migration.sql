-- AlterTable
ALTER TABLE "roof_refinements" ADD COLUMN     "photoIds" UUID[] DEFAULT ARRAY[]::UUID[];

-- CreateTable
CREATE TABLE "roof_photos" (
    "id" UUID NOT NULL,
    "requestId" UUID NOT NULL,
    "storageKey" TEXT NOT NULL,
    "widthPx" INTEGER NOT NULL,
    "heightPx" INTEGER NOT NULL,
    "sizeBytes" INTEGER NOT NULL,
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "expiresAt" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "roof_photos_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "roof_photos_storageKey_key" ON "roof_photos"("storageKey");

-- CreateIndex
CREATE INDEX "roof_photos_requestId_createdAt_idx" ON "roof_photos"("requestId", "createdAt");

-- CreateIndex
CREATE INDEX "roof_photos_expiresAt_idx" ON "roof_photos"("expiresAt");

-- AddForeignKey
ALTER TABLE "roof_photos" ADD CONSTRAINT "roof_photos_requestId_fkey" FOREIGN KEY ("requestId") REFERENCES "roof_requests"("id") ON DELETE CASCADE ON UPDATE CASCADE;

