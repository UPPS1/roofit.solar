-- CreateEnum
CREATE TYPE "UserRole" AS ENUM ('admin', 'sales');

-- CreateEnum
CREATE TYPE "MeasurementStatus" AS ENUM ('queued', 'measuring', 'measured', 'needs_manual_review', 'failed');

-- CreateEnum
CREATE TYPE "SalesStatus" AS ENUM ('new', 'in_progress', 'quoted', 'closed');

-- CreateTable
CREATE TABLE "users" (
    "id" UUID NOT NULL,
    "email" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "role" "UserRole" NOT NULL,
    "passwordHash" TEXT NOT NULL,
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "users_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "sessions" (
    "id" UUID NOT NULL,
    "tokenHash" TEXT NOT NULL,
    "userId" UUID NOT NULL,
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "expiresAt" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "sessions_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "products" (
    "id" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "widthM" DOUBLE PRECISION NOT NULL,
    "lengthM" DOUBLE PRECISION NOT NULL,
    "powerWp" DOUBLE PRECISION NOT NULL,
    "active" BOOLEAN NOT NULL DEFAULT true,
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "products_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "roof_requests" (
    "id" UUID NOT NULL,
    "address" JSONB NOT NULL,
    "buildingId" TEXT,
    "contact" JSONB NOT NULL,
    "contactEmail" TEXT NOT NULL,
    "notes" TEXT,
    "consent" JSONB NOT NULL,
    "measurementStatus" "MeasurementStatus" NOT NULL DEFAULT 'queued',
    "measurementError" JSONB,
    "salesStatus" "SalesStatus" NOT NULL DEFAULT 'new',
    "internalNotes" TEXT,
    "publicTokenHash" TEXT NOT NULL,
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMPTZ(3) NOT NULL,
    "updatedById" UUID,

    CONSTRAINT "roof_requests_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "roof_measurements" (
    "id" UUID NOT NULL,
    "requestId" UUID NOT NULL,
    "measuredAt" TIMESTAMPTZ(3) NOT NULL,
    "source" JSONB NOT NULL,
    "building" JSONB NOT NULL,
    "facets" JSONB NOT NULL,
    "edges" JSONB NOT NULL,
    "obstacles" JSONB NOT NULL,
    "totals" JSONB NOT NULL,
    "drainage" JSONB NOT NULL,
    "warnings" JSONB NOT NULL,
    "raw" JSONB,

    CONSTRAINT "roof_measurements_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "panel_layouts" (
    "id" UUID NOT NULL,
    "requestId" UUID NOT NULL,
    "measurementId" UUID NOT NULL,
    "productId" TEXT NOT NULL,
    "params" JSONB NOT NULL,
    "panels" JSONB NOT NULL,
    "perFacet" JSONB NOT NULL,
    "totals" JSONB NOT NULL,
    "production" JSONB NOT NULL,
    "isCurrent" BOOLEAN NOT NULL DEFAULT true,
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "panel_layouts_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "users_email_key" ON "users"("email");

-- CreateIndex
CREATE UNIQUE INDEX "sessions_tokenHash_key" ON "sessions"("tokenHash");

-- CreateIndex
CREATE INDEX "sessions_userId_idx" ON "sessions"("userId");

-- CreateIndex
CREATE INDEX "sessions_expiresAt_idx" ON "sessions"("expiresAt");

-- CreateIndex
CREATE UNIQUE INDEX "roof_requests_publicTokenHash_key" ON "roof_requests"("publicTokenHash");

-- CreateIndex
CREATE INDEX "roof_requests_createdAt_idx" ON "roof_requests"("createdAt");

-- CreateIndex
CREATE INDEX "roof_requests_measurementStatus_idx" ON "roof_requests"("measurementStatus");

-- CreateIndex
CREATE INDEX "roof_requests_salesStatus_idx" ON "roof_requests"("salesStatus");

-- CreateIndex
CREATE INDEX "roof_requests_contactEmail_createdAt_idx" ON "roof_requests"("contactEmail", "createdAt");

-- CreateIndex
CREATE INDEX "roof_measurements_requestId_measuredAt_idx" ON "roof_measurements"("requestId", "measuredAt");

-- CreateIndex
CREATE INDEX "panel_layouts_requestId_isCurrent_idx" ON "panel_layouts"("requestId", "isCurrent");

-- AddForeignKey
ALTER TABLE "sessions" ADD CONSTRAINT "sessions_userId_fkey" FOREIGN KEY ("userId") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "roof_requests" ADD CONSTRAINT "roof_requests_updatedById_fkey" FOREIGN KEY ("updatedById") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "roof_measurements" ADD CONSTRAINT "roof_measurements_requestId_fkey" FOREIGN KEY ("requestId") REFERENCES "roof_requests"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "panel_layouts" ADD CONSTRAINT "panel_layouts_requestId_fkey" FOREIGN KEY ("requestId") REFERENCES "roof_requests"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "panel_layouts" ADD CONSTRAINT "panel_layouts_measurementId_fkey" FOREIGN KEY ("measurementId") REFERENCES "roof_measurements"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "panel_layouts" ADD CONSTRAINT "panel_layouts_productId_fkey" FOREIGN KEY ("productId") REFERENCES "products"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- At most one current panel layout per request. Prisma cannot express a partial
-- unique index in schema.prisma, so it is added here by hand (BE-2.1).
CREATE UNIQUE INDEX "panel_layouts_one_current" ON "panel_layouts" ("requestId") WHERE "isCurrent";
