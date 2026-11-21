-- CreateEnum
CREATE TYPE "RefinementStatus" AS ENUM ('queued', 'running', 'completed', 'failed');

-- CreateTable
CREATE TABLE "roof_refinements" (
    "id" UUID NOT NULL,
    "requestId" UUID NOT NULL,
    "measurementId" UUID NOT NULL,
    "status" "RefinementStatus" NOT NULL DEFAULT 'queued',
    "model" TEXT NOT NULL,
    "agentSessionId" TEXT,
    "imagery" TEXT,
    "summary" TEXT,
    "confidence" DOUBLE PRECISION,
    "obstacles" JSONB NOT NULL DEFAULT '[]',
    "facetFindings" JSONB NOT NULL DEFAULT '[]',
    "layoutImpact" JSONB,
    "costUsd" DOUBLE PRECISION,
    "usage" JSONB,
    "error" TEXT,
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "finishedAt" TIMESTAMPTZ(3),

    CONSTRAINT "roof_refinements_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "roof_refinements_requestId_createdAt_idx" ON "roof_refinements"("requestId", "createdAt");

-- CreateIndex
CREATE INDEX "roof_refinements_status_idx" ON "roof_refinements"("status");

-- AddForeignKey
ALTER TABLE "roof_refinements" ADD CONSTRAINT "roof_refinements_requestId_fkey" FOREIGN KEY ("requestId") REFERENCES "roof_requests"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "roof_refinements" ADD CONSTRAINT "roof_refinements_measurementId_fkey" FOREIGN KEY ("measurementId") REFERENCES "roof_measurements"("id") ON DELETE CASCADE ON UPDATE CASCADE;
