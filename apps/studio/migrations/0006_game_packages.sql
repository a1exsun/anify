-- Immutable game versions, named within their author. A row is inserted once, after
-- its files are stored in the GAME_PACKAGES bucket under upload_id, never updated.
CREATE TABLE game_packages (
  upload_id TEXT PRIMARY KEY CHECK (length(upload_id) = 32),
  owner_uid TEXT NOT NULL REFERENCES users(uid) ON DELETE RESTRICT,
  game_id TEXT NOT NULL,
  major INTEGER NOT NULL CHECK (major >= 0),
  minor INTEGER NOT NULL CHECK (minor >= 0),
  patch INTEGER NOT NULL CHECK (patch >= 0),
  title TEXT NOT NULL,
  content_hash TEXT NOT NULL CHECK (length(content_hash) = 64),
  created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
  UNIQUE (owner_uid, game_id, major, minor, patch)
);

-- Who may open games to players. Empty by default and changed only by an operator
-- in D1, never through the API:
--   grant:  INSERT INTO game_publisher_grants (uid) VALUES ('<uid>');
--   revoke: UPDATE game_publisher_grants SET revoked_at = CURRENT_TIMESTAMP
--           WHERE uid = '<uid>' AND revoked_at IS NULL;
-- Granting again always creates a new grant_id, so old releases stay closed.
CREATE TABLE game_publisher_grants (
  grant_id TEXT PRIMARY KEY DEFAULT (lower(hex(randomblob(16)))),
  uid TEXT NOT NULL REFERENCES users(uid) ON DELETE RESTRICT,
  granted_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
  revoked_at TEXT
);

CREATE UNIQUE INDEX game_publisher_grants_active_idx
  ON game_publisher_grants(uid) WHERE revoked_at IS NULL;

CREATE TRIGGER game_publisher_grants_no_delete
BEFORE DELETE ON game_publisher_grants
BEGIN
  SELECT RAISE(ABORT, 'Publisher grants are kept so that their ids are never reused');
END;

CREATE TRIGGER game_publisher_grants_only_revoke
BEFORE UPDATE ON game_publisher_grants
WHEN OLD.revoked_at IS NOT NULL OR NEW.revoked_at IS NULL
  OR NEW.grant_id <> OLD.grant_id OR NEW.uid <> OLD.uid
BEGIN
  SELECT RAISE(ABORT, 'A publisher grant can only be revoked once');
END;

-- At most one version of a game is open to players, and only while grant_id is
-- active. epoch rises with every publish and withdrawal: it is the revision that
-- publishing must match, and it ends all launch tickets issued before it.
CREATE TABLE game_releases (
  owner_uid TEXT NOT NULL,
  game_id TEXT NOT NULL,
  upload_id TEXT UNIQUE REFERENCES game_packages(upload_id) ON DELETE RESTRICT,
  grant_id TEXT REFERENCES game_publisher_grants(grant_id) ON DELETE RESTRICT,
  epoch INTEGER NOT NULL CHECK (epoch >= 1),
  updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (owner_uid, game_id),
  CHECK ((upload_id IS NULL) = (grant_id IS NULL))
);
