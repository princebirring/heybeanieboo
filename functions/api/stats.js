// GET /api/stats -> {"followers":5005,"posts":167,"updated":"2026-12-24T..."}
//
// Runs on Cloudflare Pages. Visitors always get the last saved numbers; when those
// are over a day old, fresh ones are fetched from Instagram in the background.
//
// Needs two settings on the Pages project (never put the token in this repo):
//   IG_TOKEN  secret        long-lived Instagram token for Beanie's account
//   STATS     KV namespace  stores the numbers and the renewed token

const IG = "https://graph.instagram.com";
const VERSION = "v27.0";
const HOUR = 3600e3;
const DAY = 24 * HOUR;
const RETRY = HOUR; // wait between attempts, so failures don't hammer Instagram
const RENEW = 7 * DAY; // tokens last 60 days; renew them weekly

export async function onRequestGet({ env, waitUntil }) {
  if (!env.STATS || !env.IG_TOKEN) return reply({ error: "not set up" }, 503);

  const now = Date.now();
  let [stats, tried] = await Promise.all([
    env.STATS.get("stats", "json"),
    env.STATS.get("tried"),
  ]);
  const stale = !stats || now - Date.parse(stats.updated) > DAY;

  if (stale && now - Number(tried || 0) > RETRY) {
    await env.STATS.put("tried", String(now));
    const job = update(env, now).catch((e) => {
      console.error("Instagram update failed:", e.message);
      return null;
    });
    if (stats) waitUntil(job);
    else stats = await job; // very first visit: nothing saved yet
  }
  return stats ? reply(stats, 200) : reply({ error: "unavailable" }, 503);
}

async function update(env, now) {
  const token = await currentToken(env, now);
  const me = await instagram(`/${VERSION}/me`, {
    fields: "followers_count,media_count",
    access_token: token,
  });
  if (!Number.isInteger(me.followers_count) || !Number.isInteger(me.media_count)) {
    throw new Error("counts missing from reply");
  }
  const stats = {
    followers: me.followers_count,
    posts: me.media_count,
    updated: new Date(now).toISOString(),
  };
  await env.STATS.put("stats", JSON.stringify(stats));
  return stats;
}

// Uses the renewed token from storage, unless IG_TOKEN was replaced since.
async function currentToken(env, now) {
  const seed = await fingerprint(env.IG_TOKEN);
  const saved = await env.STATS.get("token", "json");
  if (!saved || saved.seed !== seed) {
    await env.STATS.put("token", JSON.stringify({ seed, value: env.IG_TOKEN, renewed: now }));
    return env.IG_TOKEN;
  }
  if (now - saved.renewed < RENEW) return saved.value;
  try {
    const fresh = await instagram("/refresh_access_token", {
      grant_type: "ig_refresh_token",
      access_token: saved.value,
    });
    if (!fresh.access_token) throw new Error("no token in reply");
    await env.STATS.put("token", JSON.stringify({ seed, value: fresh.access_token, renewed: now }));
    return fresh.access_token;
  } catch (e) {
    console.error("Token renewal failed, will try again:", e.message);
    return saved.value;
  }
}

async function instagram(path, params) {
  const res = await fetch(`${IG}${path}?${new URLSearchParams(params)}`, {
    signal: AbortSignal.timeout(8000),
  });
  const body = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(`HTTP ${res.status} code ${body.error?.code ?? "?"}`);
  return body;
}

async function fingerprint(text) {
  const hash = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(text));
  return [...new Uint8Array(hash)].map((b) => b.toString(16).padStart(2, "0")).join("");
}

function reply(body, status) {
  return Response.json(body, {
    status,
    headers: { "Cache-Control": status === 200 ? "public, max-age=600" : "no-store" },
  });
}
