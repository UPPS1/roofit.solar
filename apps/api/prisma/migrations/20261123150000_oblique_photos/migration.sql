-- CreateTable
CREATE TABLE "oblique_photos" (
    "id" UUID NOT NULL,
    "requestId" UUID NOT NULL,
    "sourceId" TEXT NOT NULL,
    "image" TEXT NOT NULL,
    "folder" TEXT NOT NULL,
    "takenOn" TEXT NOT NULL,
    "flightAltitudeM" INTEGER NOT NULL,
    "direction" TEXT NOT NULL,
    "widthPx" INTEGER NOT NULL,
    "heightPx" INTEGER NOT NULL,
    "groundCorners" JSONB NOT NULL,
    "viewAzimuthDeg" DOUBLE PRECISION NOT NULL,
    "walls" JSONB NOT NULL,
    "storageKey" TEXT,
    "fetchedAt" TIMESTAMPTZ(3) NOT NULL,
    "expiresAt" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "oblique_photos_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "oblique_photos_storageKey_key" ON "oblique_photos"("storageKey");

-- CreateIndex
CREATE INDEX "oblique_photos_expiresAt_idx" ON "oblique_photos"("expiresAt");

-- CreateIndex
CREATE UNIQUE INDEX "oblique_photos_requestId_sourceId_key" ON "oblique_photos"("requestId", "sourceId");

-- AddForeignKey
ALTER TABLE "oblique_photos" ADD CONSTRAINT "oblique_photos_requestId_fkey" FOREIGN KEY ("requestId") REFERENCES "roof_requests"("id") ON DELETE CASCADE ON UPDATE CASCADE;
