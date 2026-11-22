-- CreateTable
CREATE TABLE "roofed_areas" (
    "id" TEXT NOT NULL,
    "gmlId" TEXT,
    "ring" JSONB NOT NULL,
    "centerX" DOUBLE PRECISION NOT NULL,
    "centerY" DOUBLE PRECISION NOT NULL,
    "source" TEXT NOT NULL,
    "importedAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "roofed_areas_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "roofed_areas_centerX_centerY_idx" ON "roofed_areas"("centerX", "centerY");
