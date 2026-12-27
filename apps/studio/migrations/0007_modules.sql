-- The drafts of modules, each in a ModuleDraft object that also deletes its row here. The ID is the key to the draft, so never show it to others.
CREATE TABLE module_drafts (
  id TEXT PRIMARY KEY,
  kind TEXT NOT NULL CHECK (kind IN ('room', 'world')),
  owner_uid TEXT NOT NULL REFERENCES users(uid) ON DELETE RESTRICT,
  name TEXT NOT NULL DEFAULT '',
  updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
);

CREATE INDEX module_drafts_owner_uid_idx ON module_drafts(owner_uid);

-- Whose module it is: the first account that submitted one of this kind with this ID.
CREATE TABLE module_owners (
  kind TEXT NOT NULL CHECK (kind IN ('room', 'world')),
  module_id TEXT NOT NULL,
  owner_uid TEXT NOT NULL REFERENCES users(uid) ON DELETE RESTRICT,
  PRIMARY KEY (kind, module_id)
);
