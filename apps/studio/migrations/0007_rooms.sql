-- The drafts of rooms, each in a RoomDraft object that also deletes its row here. The ID is the key to the draft, so never show it to others.
CREATE TABLE room_drafts (
  id TEXT PRIMARY KEY,
  owner_uid TEXT NOT NULL REFERENCES users(uid) ON DELETE RESTRICT,
  name TEXT NOT NULL DEFAULT '',
  updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
);

CREATE INDEX room_drafts_owner_uid_idx ON room_drafts(owner_uid);

-- Whose room it is: the first account that submitted one with this ID.
CREATE TABLE room_owners (
  room_id TEXT PRIMARY KEY,
  owner_uid TEXT NOT NULL REFERENCES users(uid) ON DELETE RESTRICT
);
