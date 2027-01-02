-- A person's permission for Claude to act for them. A personal preference, so not in the history.
CREATE TABLE claude_connection (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  person_id INTEGER NOT NULL REFERENCES person(id) ON DELETE CASCADE,
  client TEXT NOT NULL CHECK (client IN ('claude', 'claude_code')),
  created_at TEXT NOT NULL
);

CREATE TABLE claude_token (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  token_hash TEXT NOT NULL UNIQUE,
  connection_id INTEGER NOT NULL REFERENCES claude_connection(id) ON DELETE CASCADE,
  kind TEXT NOT NULL CHECK (kind IN ('access', 'refresh')),
  expires_at TEXT NOT NULL,
  used_at TEXT CHECK (used_at IS NULL OR kind = 'refresh') -- when it was first exchanged
);

-- The history, rebuilt because SQLite cannot change a CHECK: `source` now also accepts 'claude'.
CREATE TABLE change_new (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  person_id INTEGER NOT NULL,
  person_name TEXT NOT NULL,
  at TEXT NOT NULL,
  source TEXT NOT NULL CHECK (source IN ('manual', 'assistant', 'claude')),
  action TEXT NOT NULL,
  summary TEXT NOT NULL,
  rows TEXT NOT NULL,
  undoes_id INTEGER REFERENCES change(id)
);
INSERT INTO change_new (id, person_id, person_name, at, source, action, summary, rows, undoes_id)
  SELECT id, person_id, person_name, at, source, action, summary, rows, undoes_id FROM change;
-- Carry the id counter over too, so that the id of a deleted row is not used again.
DELETE FROM sqlite_sequence WHERE name = 'change_new';
INSERT INTO sqlite_sequence (name, seq) SELECT 'change_new', seq FROM sqlite_sequence WHERE name = 'change';
DROP TABLE change;
ALTER TABLE change_new RENAME TO change;
