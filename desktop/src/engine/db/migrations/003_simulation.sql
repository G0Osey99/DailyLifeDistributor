-- Keep test schedules out of delivery history and the live quota ledger.
CREATE TABLE simulation_jobs (
  id TEXT PRIMARY KEY,
  series_id TEXT NOT NULL REFERENCES series(id),
  destination TEXT NOT NULL,
  date TEXT NOT NULL,
  sample INTEGER NOT NULL CHECK (sample IN (0,1)),
  state TEXT NOT NULL CHECK (state IN ('queued','running','failed','scheduled','cancelled')),
  snapshot TEXT NOT NULL CHECK (json_valid(snapshot)),
  checkpoint TEXT NOT NULL CHECK (json_valid(checkpoint))
);
CREATE UNIQUE INDEX one_simulation ON simulation_jobs(series_id,destination,date,sample)
WHERE state != 'cancelled' AND (sample=0 OR state != 'scheduled');
