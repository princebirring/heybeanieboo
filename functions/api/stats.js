// GET /api/stats -> {"followers":5036,"facebook":2274,"updated":"2026-12-24T..."}
//
// Runs on Cloudflare Pages. When the saved numbers are over an hour old, the next
// visit reads fresh ones from the public Instagram and Facebook embed widgets.
// No key is needed. These widgets are not a data API, so Meta can change or block
// them; if a count can't be read, the last saved one is served.
//
// Needs one setting on the Pages project:
//   STATS  KV namespace  stores the numbers

const SOURCES = {
  followers: {
    url: "https://www.instagram.com/beanie.the.boo/embed/",
    pattern: /followers_count\\*"\s*:\s*(\d+)/,
  },
  facebook: {
    url:
      "https://www.facebook.com/plugins/page.php?locale=en_US&href=" +
      encodeURIComponent("https://www.facebook.com/beanie.the.boo"),
    // whole numbers only: a rounded "2.2K" must not be read as 2
    pattern: /(?<![\d.,])(\d{1,3}(?:,\d{3})*) followers/,
  },
};
const HOUR = 3600e3; // how old the numbers may be before reading again
const RETRY = 15 * 60e3; // wait between attempts after a failure

export async function onRequestGet({ env }) {
  if (!env.STATS) return reply({ error: "not set up" }, 503);

  const now = Date.now();
  let [stats, tried] = await Promise.all([
    env.STATS.get("public-stats", "json"),
    env.STATS.get("tried"),
  ]);
  const stale = !stats?.checked || now - stats.checked >= HOUR;

  if (stale && now - Number(tried || 0) > RETRY) {
    await env.STATS.put("tried", String(now));
    // The page loads these numbers on the side, so waiting here delays nothing else.
    stats = await update(env, now, stats || {});
  }
  if (!stats?.followers && !stats?.facebook) return reply({ error: "unavailable" }, 503);
  const { checked, ...body } = stats;
  return reply(body, 200);
}

async function update(env, now, saved) {
  const names = Object.keys(SOURCES);
  const results = await Promise.allSettled(names.map((name) => read(SOURCES[name])));
  const stats = { ...saved };
  results.forEach((result, i) => {
    if (result.status === "rejected") {
      console.error(`${names[i]} count failed:`, result.reason.message);
      return;
    }
    stats[names[i]] = result.value;
    // "updated" is the date shown beside the Instagram number
    if (names[i] === "followers") stats.updated = new Date(now).toISOString();
  });
  if (results.every((r) => r.status === "fulfilled")) stats.checked = now;
  await env.STATS.put("public-stats", JSON.stringify(stats));
  return stats;
}

async function read({ url, pattern }) {
  const res = await fetch(url, {
    headers: { "User-Agent": "Mozilla/5.0 (compatible; heybeanieboo-site)", "Accept-Language": "en-US" },
    signal: AbortSignal.timeout(8000),
  });
  if (!res.ok) throw new Error(`HTTP ${res.status}`);
  const count = Number((await res.text()).match(pattern)?.[1].replaceAll(",", ""));
  if (!Number.isInteger(count) || count < 1) throw new Error("no count in the page");
  return count;
}

function reply(body, status) {
  return Response.json(body, {
    status,
    headers: { "Cache-Control": status === 200 ? "public, max-age=300" : "no-store" },
  });
}
