// https://transfuseapp.com/latest tells Transfuse the newest version, and counts the checks.
// It adds up the checks and the requests that the apps sent, for each day. It doesn't store or log addresses, and it can't tell two apps apart.
// Once a day it also stores GitHub's own numbers for the repository: downloads, visits and where the visits came from.
const LATEST = "https://github.com/s-kris/transfuse/releases/latest";
const GITHUB = "https://api.github.com/repos/s-kris/transfuse";

export default {
  async fetch(request, env, ctx) {
    const url = new URL(request.url);
    if (url.pathname !== "/latest" || request.method !== "GET") return new Response("Not found\n", { status: 404 });
    const version = url.searchParams.get("version") ?? "";
    const system = url.searchParams.get("system") ?? "";
    const first = url.searchParams.get("first") ?? "";
    if (/^\d{1,3}\.\d{1,3}\.\d{1,3}$/.test(version) && ["mac", "windows", "linux"].includes(system) && ["day", "week", "month"].includes(first)) {
      ctx.waitUntil(count(env, version, system, first));
      const requests = url.searchParams.get("requests") ?? "";
      if (/^[1-9]\d{0,5}$/.test(requests)) ctx.waitUntil(add(env, system, Number(requests)));
    }
    const newest = await latest(ctx);
    if (!newest) return new Response("Try again later\n", { status: 503 });
    return new Response(newest + "\n", { headers: { "content-type": "text/plain", "cache-control": "no-store" } });
  },

  // Runs shortly before midnight UTC, see wrangler.toml. The day is the planned one, also when the run starts late.
  async scheduled(controller, env) {
    await record(env, new Date(controller.scheduledTime).toISOString().slice(0, 10));
  },
};

async function count(env, version, system, first) {
  const day = new Date().toISOString().slice(0, 10);
  await env.DB.prepare(
    "INSERT INTO checks VALUES (?, ?, ?, ?, 1) ON CONFLICT DO UPDATE SET n = n + 1",
  ).bind(day, version, system, first).run();
}

async function add(env, system, requests) {
  const day = new Date().toISOString().slice(0, 10);
  await env.DB.prepare(
    "INSERT INTO requests VALUES (?, ?, ?) ON CONFLICT DO UPDATE SET n = n + excluded.n",
  ).bind(day, system, requests).run();
}

// GitHub's page of the latest release redirects to its version. Its answer is kept for ten minutes.
async function latest(ctx) {
  const kept = await caches.default.match(LATEST);
  if (kept) return kept.text();
  const reply = await fetch(LATEST, { redirect: "manual", headers: { "user-agent": "transfuse-updates" } });
  const version = /\/tag\/v(\d+\.\d+\.\d+)$/.exec(reply.headers.get("location") ?? "")?.[1];
  if (version) ctx.waitUntil(caches.default.put(LATEST, new Response(version, { headers: { "cache-control": "max-age=600" } })));
  return version;
}

// GitHub keeps one running total of downloads for each file, and forgets visits after 14 days. So we store both each day.
// A later run replaces the rows of the days it sees again, because GitHub's numbers for today aren't final yet.
async function record(env, day) {
  const downloads = [];
  for (let page = 1; ; page++) {
    const releases = await github(env, `/releases?per_page=100&page=${page}`);
    for (const release of releases) {
      for (const file of release.assets) if (file.download_count) downloads.push([release.tag_name, file.name, file.download_count]);
    }
    if (releases.length < 100) break;
  }
  const [views, clones, referrers] = await Promise.all(
    ["/traffic/views", "/traffic/clones", "/traffic/popular/referrers"].map((path) => github(env, path)),
  );
  const visits = {};
  for (const v of views.views) visits[v.timestamp.slice(0, 10)] = [v.count, v.uniques, 0, 0];
  for (const c of clones.clones) (visits[c.timestamp.slice(0, 10)] ??= [0, 0, 0, 0]).splice(2, 2, c.count, c.uniques);
  const cell = (i) => `json_extract(value, '$[${i}]')`;
  await env.DB.batch([
    env.DB.prepare(
      `INSERT INTO downloads SELECT ?1, ${cell(0)}, ${cell(1)}, ${cell(2)} FROM json_each(?2) WHERE true ON CONFLICT DO UPDATE SET n = excluded.n`,
    ).bind(day, JSON.stringify(downloads)),
    env.DB.prepare(
      `INSERT INTO visits SELECT ${cell(0)}, ${cell(1)}, ${cell(2)}, ${cell(3)}, ${cell(4)} FROM json_each(?1) WHERE true
       ON CONFLICT DO UPDATE SET views = excluded.views, visitors = excluded.visitors, clones = excluded.clones, cloners = excluded.cloners`,
    ).bind(JSON.stringify(Object.entries(visits).map(([date, numbers]) => [date, ...numbers]))),
    env.DB.prepare(
      `INSERT INTO referrers SELECT ?1, ${cell(0)}, ${cell(1)}, ${cell(2)} FROM json_each(?2) WHERE true
       ON CONFLICT DO UPDATE SET views = excluded.views, visitors = excluded.visitors`,
    ).bind(day, JSON.stringify(referrers.map((r) => [r.referrer, r.count, r.uniques]))),
  ]);
}

// The token is the secret GITHUB_TOKEN. Visits need one that may read the repository's "Administration" settings.
async function github(env, path) {
  const reply = await fetch(GITHUB + path, {
    headers: { authorization: `Bearer ${env.GITHUB_TOKEN}`, accept: "application/vnd.github+json", "user-agent": "transfuse-updates" },
  });
  if (!reply.ok) throw new Error(`GitHub answered ${reply.status} for ${path}`);
  return reply.json();
}
