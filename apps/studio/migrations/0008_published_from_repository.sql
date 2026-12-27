-- Players get the worlds on dev of the repository. This database holds only the drafts of the editor.
DROP TABLE world_publications;
ALTER TABLE worlds DROP COLUMN published_revision;
ALTER TABLE worlds DROP COLUMN published_at;
