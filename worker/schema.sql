-- The year log. One row per checked year: nothing that identifies a visitor (no address, agent, cookie or id).
-- No index: each index would add a written row per event (D1 pricing).
CREATE TABLE IF NOT EXISTS year_log (
  year  INTEGER NOT NULL,                        -- the year checked; the Worker accepts only data/fmi-dec24.json's range
  ts    TEXT    NOT NULL,                        -- server time, UTC, to the second: 2026-12-24T18:03:07Z
  first INTEGER NOT NULL CHECK (first IN (0, 1)) -- 1 = the first check on this visit
);

-- Events accepted per UTC day, for the whole-site daily cap. day = days since 1970-01-01 (INTEGER PRIMARY KEY is
-- the rowid itself, so it adds no index row).
CREATE TABLE IF NOT EXISTS daily_count (
  day INTEGER PRIMARY KEY,
  n   INTEGER NOT NULL
);
