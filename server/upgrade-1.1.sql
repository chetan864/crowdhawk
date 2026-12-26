-- Run once, before putting server 1.1 online. The older server keeps working after it.
ALTER TABLE users ADD COLUMN hd TEXT NOT NULL DEFAULT '';
ALTER TABLE places ADD COLUMN priv INTEGER NOT NULL DEFAULT 0;
ALTER TABLE places ADD COLUMN domain TEXT NOT NULL DEFAULT '';
CREATE TABLE IF NOT EXISTS members (place_id TEXT NOT NULL, email TEXT NOT NULL, created INTEGER NOT NULL, PRIMARY KEY (place_id, email));
CREATE TABLE IF NOT EXISTS reports (id TEXT PRIMARY KEY, place_id TEXT NOT NULL, point TEXT NOT NULL, kind TEXT NOT NULL, n INTEGER NOT NULL, first INTEGER NOT NULL, last INTEGER NOT NULL, UNIQUE (place_id, point, kind));
