CREATE TABLE content_import_archives (
  id TEXT PRIMARY KEY,
  world_id TEXT NOT NULL,
  source_label TEXT NOT NULL,
  payload_json TEXT NOT NULL CHECK (json_valid(payload_json)),
  payload_hash TEXT NOT NULL,
  imported_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
);

CREATE INDEX content_import_archives_world_idx
  ON content_import_archives(world_id, imported_at DESC);
