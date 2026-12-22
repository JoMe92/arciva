-- Archive state and tags of projects. The API adds these columns on startup.
-- Apply by hand using: psql "$DATABASE_URL" -f backend/migrations/012_project_archive_and_tags.sql

ALTER TABLE projects ADD COLUMN IF NOT EXISTS tags JSON;
ALTER TABLE projects ADD COLUMN IF NOT EXISTS archived_at TIMESTAMPTZ;
