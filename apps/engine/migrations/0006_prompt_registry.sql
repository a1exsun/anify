CREATE TABLE prompt_registry (
  id INTEGER PRIMARY KEY CHECK (id = 1),
  revision INTEGER NOT NULL,
  draft_json TEXT NOT NULL CHECK(json_valid(draft_json)),
  published_revision INTEGER NOT NULL,
  published_hash TEXT NOT NULL,
  updated_by TEXT NOT NULL,
  updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
  published_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
);
CREATE TABLE prompt_revisions (
  revision INTEGER PRIMARY KEY,
  source_json TEXT NOT NULL CHECK(json_valid(source_json)),
  created_by TEXT NOT NULL,
  created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
);
