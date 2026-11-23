-- CC-10: capture info of a customer photo (photo guide): kind, walls, facing, camera, quality warnings.
ALTER TABLE "roof_photos" ADD COLUMN "capture" JSONB;
