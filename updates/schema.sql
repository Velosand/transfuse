-- One row for each day, version, system and kind of first check. There is nothing about people here.
CREATE TABLE IF NOT EXISTS checks (
  day TEXT NOT NULL,
  version TEXT NOT NULL,
  system TEXT NOT NULL,
  first TEXT NOT NULL,
  n INTEGER NOT NULL,
  PRIMARY KEY (day, version, system, first)
);

-- How many requests all apps together sent, by the day they were reported.
CREATE TABLE IF NOT EXISTS requests (
  day TEXT NOT NULL,
  system TEXT NOT NULL,
  n INTEGER NOT NULL,
  PRIMARY KEY (day, system)
);

-- The three tables below hold GitHub's own numbers for the repository, read once a day.

-- GitHub's running total of downloads for each release file, as it stood at the end of that day.
-- Downloads on one day are the difference to the day before.
CREATE TABLE IF NOT EXISTS downloads (
  day TEXT NOT NULL,
  tag TEXT NOT NULL,
  file TEXT NOT NULL,
  n INTEGER NOT NULL,
  PRIMARY KEY (day, tag, file)
);

-- Views and clones of the repository on that day, and how many different visitors made them.
CREATE TABLE IF NOT EXISTS visits (
  day TEXT NOT NULL PRIMARY KEY,
  views INTEGER NOT NULL,
  visitors INTEGER NOT NULL,
  clones INTEGER NOT NULL,
  cloners INTEGER NOT NULL
);

-- Where visitors came from. GitHub gives the ten largest sources over the 14 days up to that day, not for the day alone.
CREATE TABLE IF NOT EXISTS referrers (
  day TEXT NOT NULL,
  referrer TEXT NOT NULL,
  views INTEGER NOT NULL,
  visitors INTEGER NOT NULL,
  PRIMARY KEY (day, referrer)
);
