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

-- The tables below hold GitHub's numbers for the repository and Cloudflare's numbers for the website, read once a day.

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

-- The same for each week, which starts on a Monday. Someone who came on three days is one visitor here,
-- so this isn't the sum of the days. The newest week is replaced until GitHub's 14 days no longer hold all of it.
CREATE TABLE IF NOT EXISTS weeks (
  week TEXT NOT NULL PRIMARY KEY,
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

-- The pages of the repository that were opened most. Like the sources, GitHub gives the ten largest over the 14 days up to that day.
CREATE TABLE IF NOT EXISTS pages (
  day TEXT NOT NULL,
  path TEXT NOT NULL,
  views INTEGER NOT NULL,
  visitors INTEGER NOT NULL,
  PRIMARY KEY (day, path)
);

-- Stars, forks and watchers of the repository, as they stood at the end of that day.
CREATE TABLE IF NOT EXISTS totals (
  day TEXT NOT NULL PRIMARY KEY,
  stars INTEGER NOT NULL,
  forks INTEGER NOT NULL,
  watchers INTEGER NOT NULL
);

-- Visits to transfuseapp.com on that day, from Cloudflare Web Analytics. Only browsers that run its script are counted.
-- kind 'all' is the day's total and 'bots' the visits Cloudflare took for programs; both have an empty name.
-- The other kinds split the total, without bots: 'page', 'source' (the site the visitor came from, empty if none),
-- 'country', 'device', 'browser' and 'system'. loads counts pages, visits counts arrivals from another site.
CREATE TABLE IF NOT EXISTS site (
  day TEXT NOT NULL,
  kind TEXT NOT NULL,
  name TEXT NOT NULL,
  visits INTEGER NOT NULL,
  loads INTEGER NOT NULL,
  PRIMARY KEY (day, kind, name)
);

-- Everything Cloudflare served for transfuseapp.com on that day, also to programs and to browsers that block scripts.
-- addresses counts different internet addresses. No address is stored.
CREATE TABLE IF NOT EXISTS site_requests (
  day TEXT NOT NULL PRIMARY KEY,
  requests INTEGER NOT NULL,
  page_views INTEGER NOT NULL,
  addresses INTEGER NOT NULL,
  bytes INTEGER NOT NULL,
  cached INTEGER NOT NULL,
  threats INTEGER NOT NULL
);
