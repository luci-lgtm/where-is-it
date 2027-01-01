-- One row per device that wants notifications. A device preference, so not in the history.
CREATE TABLE push_subscription (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  person_id INTEGER NOT NULL REFERENCES person(id) ON DELETE CASCADE,
  endpoint TEXT NOT NULL UNIQUE,
  p256dh TEXT NOT NULL,
  auth TEXT NOT NULL
);

-- What was already announced. No foreign key: an undone removal brings the entry back.
CREATE TABLE sent_notification (
  stock_entry_id INTEGER NOT NULL,
  expires_on TEXT NOT NULL,
  kind TEXT NOT NULL CHECK (kind IN ('soon', 'expired')),
  UNIQUE (stock_entry_id, expires_on, kind)
);
