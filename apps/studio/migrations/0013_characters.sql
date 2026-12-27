-- Characters are a third kind of module. SQLite cannot change a CHECK, so both tables are made again with what they hold.
CREATE TABLE new_module_drafts (
  id TEXT PRIMARY KEY,
  kind TEXT NOT NULL CHECK (kind IN ('room', 'world', 'character')),
  owner_uid TEXT NOT NULL REFERENCES users(uid) ON DELETE RESTRICT,
  name TEXT NOT NULL DEFAULT '',
  updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
  -- What became of the last time a draft was submitted, and the pull request that tells. One that was submitted once stays until its owner deletes it.
  state TEXT NOT NULL DEFAULT 'draft' CHECK (state IN ('draft', 'submitted', 'live', 'declined')),
  pull_request TEXT,
  -- Whether the draft has a preview.jpg or a portrait.webp.
  has_cover INTEGER NOT NULL DEFAULT 0
);
INSERT INTO new_module_drafts (id, kind, owner_uid, name, updated_at, state, pull_request, has_cover)
  SELECT id, kind, owner_uid, name, updated_at, state, pull_request, has_cover FROM module_drafts;
DROP TABLE module_drafts;
ALTER TABLE new_module_drafts RENAME TO module_drafts;
CREATE INDEX module_drafts_owner_uid_idx ON module_drafts(owner_uid);

-- Whose module it is: the first account that submitted one of this kind with this ID.
CREATE TABLE new_module_owners (
  kind TEXT NOT NULL CHECK (kind IN ('room', 'world', 'character')),
  module_id TEXT NOT NULL,
  owner_uid TEXT NOT NULL REFERENCES users(uid) ON DELETE RESTRICT,
  PRIMARY KEY (kind, module_id)
);
INSERT INTO new_module_owners (kind, module_id, owner_uid) SELECT kind, module_id, owner_uid FROM module_owners;
DROP TABLE module_owners;
ALTER TABLE new_module_owners RENAME TO module_owners;
