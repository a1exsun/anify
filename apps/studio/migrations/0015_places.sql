-- Where a room stands, as the JSON of `place` in its room.json. The player chooses it, so it is not in the draft that the AI changes. Empty for worlds, characters and the rooms that were begun before.
ALTER TABLE module_drafts ADD COLUMN place TEXT;

-- The apartments that are taken. A row is there while a pull request offers the room with it or players get the room from there.
CREATE TABLE module_apartments (
  building TEXT NOT NULL,
  unit INTEGER NOT NULL,
  module_id TEXT NOT NULL,
  -- The open pull request. Empty while one is being opened, which `claimed_at` in seconds then ends if it never does.
  pull_request TEXT,
  claimed_at INTEGER NOT NULL DEFAULT (unixepoch()),
  published INTEGER NOT NULL DEFAULT 0,
  PRIMARY KEY (building, unit)
);
