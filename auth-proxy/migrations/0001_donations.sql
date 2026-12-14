CREATE TABLE IF NOT EXISTS donations (
  seq INTEGER PRIMARY KEY AUTOINCREMENT,
  source TEXT NOT NULL CHECK (source IN ('kofi')),
  event_id TEXT NOT NULL,
  amount TEXT NOT NULL,
  currency TEXT NOT NULL,
  name TEXT NOT NULL,
  message TEXT NOT NULL,
  created_at TEXT NOT NULL,
  received_at INTEGER NOT NULL,
  UNIQUE (source, event_id)
);

CREATE INDEX IF NOT EXISTS donations_source_seq ON donations (source, seq);
CREATE INDEX IF NOT EXISTS donations_received_at ON donations (received_at);
