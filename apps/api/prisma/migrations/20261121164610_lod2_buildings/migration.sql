-- CreateTable
CREATE TABLE "lod2_buildings" (
    "id" TEXT NOT NULL,
    "ehrCode" TEXT,
    "adsOid" TEXT,
    "etakId" TEXT,
    "gmlId" TEXT,
    "alsYear" TEXT,
    "lod2Modified" TEXT,
    "footprint" JSONB NOT NULL,
    "areaM2" DOUBLE PRECISION NOT NULL,
    "centerX" DOUBLE PRECISION NOT NULL,
    "centerY" DOUBLE PRECISION NOT NULL,
    "cityGml" TEXT NOT NULL,
    "source" TEXT NOT NULL,
    "importedAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "lod2_buildings_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "lod2_buildings_centerX_centerY_idx" ON "lod2_buildings"("centerX", "centerY");

-- CreateIndex
CREATE INDEX "lod2_buildings_ehrCode_idx" ON "lod2_buildings"("ehrCode");
