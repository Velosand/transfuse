// https://transfuseapp.com/latest tells Transfuse the newest version, and counts the checks.
// It adds up the checks and the requests that the apps sent, for each day. It doesn't store or log addresses, and it can't tell two apps apart.
// Once a day it also stores GitHub's numbers for the repository and Cloudflare's numbers for the website: downloads, visits
// and where the visits came from. Both are totals that GitHub and Cloudflare already have.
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
    const day = new Date(controller.scheduledTime).toISOString().slice(0, 10);
    const runs = await Promise.allSettled([repository(env, day), website(env, day)]);
    const failed = runs.find((run) => run.status === "rejected");
    if (failed) throw failed.reason;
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
async function repository(env, day) {
  const downloads = [];
  for (let page = 1; ; page++) {
    const releases = await github(env, `/releases?per_page=100&page=${page}`);
    for (const release of releases) {
      for (const file of release.assets) if (file.download_count) downloads.push([release.tag_name, file.name, file.download_count]);
    }
    if (releases.length < 100) break;
  }
  const [totals, views, clones, weekViews, weekClones, referrers, pages] = await Promise.all(
    ["", "/traffic/views", "/traffic/clones", "/traffic/views?per=week", "/traffic/clones?per=week", "/traffic/popular/referrers", "/traffic/popular/paths"]
      .map((path) => github(env, path)),
  );
  // One row for each day or week: views, visitors, clones, cloners.
  const visits = (views, clones) => {
    const all = {};
    for (const v of views.views) all[v.timestamp.slice(0, 10)] = [v.count, v.uniques, 0, 0];
    for (const c of clones.clones) (all[c.timestamp.slice(0, 10)] ??= [0, 0, 0, 0]).splice(2, 2, c.count, c.uniques);
    return Object.entries(all).map(([date, numbers]) => [date, ...numbers]);
  };
  const replace = "views = excluded.views, visitors = excluded.visitors, clones = excluded.clones, cloners = excluded.cloners";
  await env.DB.batch([
    env.DB.prepare("INSERT INTO totals VALUES (?, ?, ?, ?) ON CONFLICT DO UPDATE SET stars = excluded.stars, forks = excluded.forks, watchers = excluded.watchers")
      .bind(day, totals.stargazers_count, totals.forks_count, totals.subscribers_count),
    rows(env, "downloads", 4, "n = excluded.n", downloads.map((row) => [day, ...row])),
    rows(env, "visits", 5, replace, visits(views, clones)),
    // GitHub's first week is cut off where its 14 days begin, so only weeks that start on a Monday are kept.
    rows(env, "weeks", 5, replace, visits(weekViews, weekClones).filter(([week]) => new Date(week).getUTCDay() === 1)),
    rows(env, "referrers", 4, SEEN, referrers.map((r) => [day, r.referrer, r.count, r.uniques])),
    rows(env, "pages", 4, SEEN, pages.map((p) => [day, p.path, p.count, p.uniques])),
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

// What Cloudflare Web Analytics splits the visits to the website by. Cloudflare forgets them after about six months.
const SPLITS = { page: "requestPath", source: "refererHost", country: "countryName", device: "deviceType", browser: "userAgentBrowser", system: "userAgentOS" };

// Stores the last three days again each time, because Cloudflare's numbers for today aren't final yet.
// The secrets are CLOUDFLARE_TOKEN (may only read analytics), CLOUDFLARE_ACCOUNT and CLOUDFLARE_ZONE.
async function website(env, day) {
  // Sorted by count, because sorting by visits gave no rows at all for the split by device.
  const visits = (bot) => `rumPageloadEventsAdaptiveGroups(limit: 5000, orderBy: [count_DESC],
    filter: { date_geq: $from, date_leq: $to, requestHost: "transfuseapp.com", bot: ${bot} })`;
  const query = `query ($account: string, $zone: string, $from: Date, $to: Date) { viewer {
    accounts(filter: { accountTag: $account }) {
      all: ${visits(0)} { count sum { visits } dimensions { date } }
      bots: ${visits(1)} { count sum { visits } dimensions { date } }
      ${Object.entries(SPLITS).map(([kind, by]) => `${kind}: ${visits(0)} { count sum { visits } dimensions { date name: ${by} } }`).join("\n")}
    }
    zones(filter: { zoneTag: $zone }) {
      httpRequests1dGroups(limit: 10, filter: { date_geq: $from, date_leq: $to }) {
        dimensions { date } sum { requests pageViews bytes cachedRequests threats } uniq { uniques }
      }
    }
  } }`;
  const from = new Date(Date.parse(day) - 2 * 86400000).toISOString().slice(0, 10);
  const reply = await fetch("https://api.cloudflare.com/client/v4/graphql", {
    method: "POST",
    headers: { authorization: `Bearer ${env.CLOUDFLARE_TOKEN}`, "content-type": "application/json" },
    body: JSON.stringify({ query, variables: { account: env.CLOUDFLARE_ACCOUNT, zone: env.CLOUDFLARE_ZONE, from, to: day } }),
  });
  const answer = await reply.json().catch(() => null);
  if (!reply.ok || !answer?.data || answer.errors) throw new Error(`Cloudflare answered ${reply.status}: ${JSON.stringify(answer?.errors)}`);
  const site = Object.entries(answer.data.viewer.accounts[0]).flatMap(([kind, groups]) =>
    groups.map((g) => [g.dimensions.date, kind, g.dimensions.name ?? "", g.sum.visits, g.count]),
  );
  const requests = answer.data.viewer.zones[0].httpRequests1dGroups.map((g) =>
    [g.dimensions.date, g.sum.requests, g.sum.pageViews, g.uniq.uniques, g.sum.bytes, g.sum.cachedRequests, g.sum.threats],
  );
  await env.DB.batch([
    rows(env, "site", 5, "visits = excluded.visits, loads = excluded.loads", site),
    rows(env, "site_requests", 7,
      "requests = excluded.requests, page_views = excluded.page_views, addresses = excluded.addresses, bytes = excluded.bytes, cached = excluded.cached, threats = excluded.threats",
      requests),
  ]);
}

const SEEN = "views = excluded.views, visitors = excluded.visitors";

// One statement that stores a whole list. A row that is there already gets the new numbers.
function rows(env, table, columns, replace, list) {
  const cells = Array.from({ length: columns }, (_, i) => `json_extract(value, '$[${i}]')`).join(", ");
  return env.DB.prepare(`INSERT INTO ${table} SELECT ${cells} FROM json_each(?) WHERE true ON CONFLICT DO UPDATE SET ${replace}`).bind(JSON.stringify(list));
}
