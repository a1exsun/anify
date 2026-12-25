PRAGMA foreign_keys = ON;

CREATE TABLE users (
  uid TEXT PRIMARY KEY,
  email TEXT NOT NULL COLLATE NOCASE UNIQUE,
  created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
);

CREATE TABLE worlds (
  id TEXT PRIMARY KEY,
  owner_uid TEXT NOT NULL REFERENCES users(uid) ON DELETE RESTRICT,
  display_name TEXT NOT NULL,
  current_revision INTEGER NOT NULL DEFAULT 0 CHECK (current_revision >= 0),
  published_revision INTEGER CHECK (published_revision IS NULL OR published_revision >= 1),
  created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
  published_at TEXT
);

CREATE INDEX worlds_owner_uid_idx ON worlds(owner_uid);

CREATE TABLE world_members (
  world_id TEXT NOT NULL REFERENCES worlds(id) ON DELETE CASCADE,
  user_uid TEXT NOT NULL REFERENCES users(uid) ON DELETE CASCADE,
  role TEXT NOT NULL CHECK (role = 'editor'),
  created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (world_id, user_uid)
);

CREATE INDEX world_members_user_uid_idx ON world_members(user_uid);

CREATE TABLE world_revisions (
  world_id TEXT NOT NULL REFERENCES worlds(id) ON DELETE CASCADE,
  revision INTEGER NOT NULL CHECK (revision >= 1),
  source_json TEXT NOT NULL CHECK (json_valid(source_json)),
  created_by TEXT NOT NULL REFERENCES users(uid) ON DELETE RESTRICT,
  created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (world_id, revision)
);

CREATE TABLE world_publications (
  id TEXT PRIMARY KEY,
  world_id TEXT NOT NULL REFERENCES worlds(id) ON DELETE CASCADE,
  revision INTEGER NOT NULL,
  status TEXT NOT NULL CHECK (status IN ('publishing', 'published', 'failed')),
  source_hash TEXT NOT NULL,
  bundle_bytes INTEGER NOT NULL CHECK (bundle_bytes >= 0),
  requested_by TEXT NOT NULL REFERENCES users(uid) ON DELETE RESTRICT,
  error_message TEXT,
  created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
  completed_at TEXT,
  FOREIGN KEY (world_id, revision) REFERENCES world_revisions(world_id, revision)
);

CREATE INDEX world_publications_world_created_idx
  ON world_publications(world_id, created_at DESC);
