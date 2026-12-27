-- What became of the last time a draft was submitted, and the pull request that tells. One that was submitted once stays until its owner deletes it.
ALTER TABLE module_drafts ADD COLUMN state TEXT NOT NULL DEFAULT 'draft' CHECK (state IN ('draft', 'submitted', 'live', 'declined'));
ALTER TABLE module_drafts ADD COLUMN pull_request TEXT;
-- Whether the draft has a preview.jpg.
ALTER TABLE module_drafts ADD COLUMN has_cover INTEGER NOT NULL DEFAULT 0;
