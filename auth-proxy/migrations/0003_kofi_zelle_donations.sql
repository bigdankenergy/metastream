CREATE TABLE donations_kofi_zelle (
  seq INTEGER PRIMARY KEY AUTOINCREMENT,
  source TEXT NOT NULL CHECK (source IN ('kofi', 'zelle')),
  event_id TEXT NOT NULL,
  amount TEXT NOT NULL,
  currency TEXT NOT NULL,
  name TEXT NOT NULL,
  message TEXT NOT NULL,
  created_at TEXT NOT NULL,
  received_at INTEGER NOT NULL,
  UNIQUE (source, event_id)
);

INSERT INTO donations_kofi_zelle (seq, source, event_id, amount, currency, name, message, created_at, received_at)
SELECT seq, source, event_id, amount, currency, name, message, created_at, received_at
FROM donations
WHERE source IN ('kofi', 'zelle');

DROP TABLE donations;
ALTER TABLE donations_kofi_zelle RENAME TO donations;

CREATE INDEX donations_source_seq ON donations (source, seq);
CREATE INDEX donations_received_at ON donations (received_at);
