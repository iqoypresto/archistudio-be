ALTER TABLE "projects" DROP CONSTRAINT IF EXISTS "projects_site_manager_id_fkey";
DROP INDEX IF EXISTS "projects_site_manager_id_idx";
ALTER TABLE "projects" DROP COLUMN IF EXISTS "site_manager_id";
