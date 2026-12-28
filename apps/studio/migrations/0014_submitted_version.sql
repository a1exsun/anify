-- The version of a draft and the one that was submitted last, so that a list can tell which drafts changed after that.
ALTER TABLE module_drafts ADD COLUMN version INTEGER NOT NULL DEFAULT 0;
ALTER TABLE module_drafts ADD COLUMN submitted_version INTEGER NOT NULL DEFAULT 0;
