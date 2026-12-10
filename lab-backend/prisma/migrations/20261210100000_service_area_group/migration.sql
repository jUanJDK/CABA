-- Add the catalog group to services. Existing services remain valid with NULL.
ALTER TABLE "Service" ADD COLUMN "area" TEXT;
