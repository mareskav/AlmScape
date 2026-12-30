-- Usage and diagnostics live apart, with nothing to join one report to another: no install ID, no address, no time of day.
-- The ids are random, so the order of rows does not pair them up either.

CREATE TABLE IF NOT EXISTS usage (
  id INTEGER PRIMARY KEY, day TEXT NOT NULL, app TEXT NOT NULL, arch TEXT NOT NULL, os INTEGER NOT NULL, lang TEXT NOT NULL,
  first_day INTEGER NOT NULL, first_week INTEGER NOT NULL, first_month INTEGER NOT NULL, first_ever INTEGER NOT NULL
);
CREATE TABLE IF NOT EXISTS perf (
  id INTEGER PRIMARY KEY, day TEXT NOT NULL, app TEXT NOT NULL, arch TEXT NOT NULL, os INTEGER NOT NULL, gpu TEXT NOT NULL,
  view TEXT NOT NULL, quality TEXT NOT NULL, battery INTEGER NOT NULL, fps_target INTEGER NOT NULL, fps REAL NOT NULL,
  cpu REAL NOT NULL, memory_mb INTEGER NOT NULL, gpu_ms REAL, monitors INTEGER NOT NULL, screen TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS crash (
  id INTEGER PRIMARY KEY, day TEXT NOT NULL, app TEXT NOT NULL, arch TEXT NOT NULL, os INTEGER NOT NULL,
  source TEXT NOT NULL, type TEXT NOT NULL, code INTEGER, detail TEXT NOT NULL, frames TEXT NOT NULL
);

-- What is left after 90 days.
CREATE TABLE IF NOT EXISTS usage_month (
  month TEXT NOT NULL, app TEXT NOT NULL, arch TEXT NOT NULL,
  reports INTEGER NOT NULL, days INTEGER NOT NULL, weeks INTEGER NOT NULL, months INTEGER NOT NULL, installs INTEGER NOT NULL,
  PRIMARY KEY (month, app, arch)
);
CREATE TABLE IF NOT EXISTS perf_month (
  month TEXT NOT NULL, gpu TEXT NOT NULL, view TEXT NOT NULL, quality TEXT NOT NULL,
  reports INTEGER NOT NULL, fps_sum REAL NOT NULL, cpu_sum REAL NOT NULL, gpu_ms_sum REAL NOT NULL, gpu_ms_reports INTEGER NOT NULL,
  PRIMARY KEY (month, gpu, view, quality)
);
CREATE TABLE IF NOT EXISTS crash_month (
  month TEXT NOT NULL, app TEXT NOT NULL, source TEXT NOT NULL, type TEXT NOT NULL, reports INTEGER NOT NULL,
  PRIMARY KEY (month, app, source, type)
);

-- Reports taken today, so a flood stops at a cap.
CREATE TABLE IF NOT EXISTS taken (day TEXT PRIMARY KEY, n INTEGER NOT NULL);
