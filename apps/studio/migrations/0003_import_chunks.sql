CREATE TABLE content_import_chunks (
  import_id TEXT NOT NULL,
  kind TEXT NOT NULL,
  chunk_index INTEGER NOT NULL,
  chunk TEXT NOT NULL,
  PRIMARY KEY (import_id, kind, chunk_index)
);
