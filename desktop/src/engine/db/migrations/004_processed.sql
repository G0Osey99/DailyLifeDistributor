-- Preserve queued work and history while adding an unscheduled completion state.
ALTER TABLE simulation_jobs RENAME TO prior_jobs;
CREATE TABLE simulation_jobs (
  id TEXT PRIMARY KEY,
  series_id TEXT NOT NULL REFERENCES series(id),
  destination TEXT NOT NULL,
  date TEXT NOT NULL,
  sample INTEGER NOT NULL CHECK (sample IN (0,1)),
  state TEXT NOT NULL CHECK (state IN ('queued','running','failed','scheduled','processed','cancelled')),
  snapshot TEXT NOT NULL CHECK (json_valid(snapshot)),
  checkpoint TEXT NOT NULL CHECK (json_valid(checkpoint))
);
INSERT INTO simulation_jobs SELECT * FROM prior_jobs ORDER BY rowid;
DROP TABLE prior_jobs;
CREATE UNIQUE INDEX one_simulation ON simulation_jobs(series_id,destination,date,sample)
WHERE state != 'cancelled' AND (sample=0 OR state NOT IN ('scheduled','processed'));
