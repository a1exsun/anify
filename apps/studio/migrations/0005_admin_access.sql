ALTER TABLE users ADD COLUMN role TEXT NOT NULL DEFAULT 'member'
  CHECK (role IN ('member', 'admin'));

-- Only explicitly designated test accounts may be edited through Studio.
-- These UIDs need not have signed in to Studio.
CREATE TABLE admin_test_players (
  uid TEXT PRIMARY KEY CHECK (length(uid) BETWEEN 1 AND 128),
  created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
);
