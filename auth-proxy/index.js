// OAuth token proxy: adds the Kick/Restream client secrets server-side so they never ship in the apps.
// POST /kick/token or /restream/token with the usual form body, minus client_id/secret. Upstream reply is passed through.
const UPSTREAM = {
  kick: "https://id.kick.com/oauth/token",
  restream: "https://api.restream.io/oauth/token",
};

const DONATION_SOURCES = {
  kofi: "KOFI_WEBHOOK_TOKEN",
  zelle: "ZELLE_WEBHOOK_TOKEN",
};

const json = (body, status = 200) =>
  new Response(JSON.stringify(body), {
    status,
    headers: { "content-type": "application/json; charset=utf-8", "cache-control": "no-store" },
  });

async function sameSecret(a, b) {
  const encoder = new TextEncoder();
  const [left, right] = await Promise.all([
    crypto.subtle.digest("SHA-256", encoder.encode(a)),
    crypto.subtle.digest("SHA-256", encoder.encode(b)),
  ]);
  const x = new Uint8Array(left);
  const y = new Uint8Array(right);
  let diff = 0;
  for (let i = 0; i < x.length; i++) diff |= x[i] ^ y[i];
  return diff === 0;
}

async function authorized(request, env, source) {
  const expected = env[DONATION_SOURCES[source]];
  const match = /^Bearer ([^\s]+)$/.exec(request.headers.get("authorization") ?? "");
  return Boolean(expected && match && await sameSecret(match[1], expected));
}

function donation(body) {
  if (!body || typeof body !== "object" || Array.isArray(body)) return null;
  const id = typeof body.id === "string" ? body.id.trim() : "";
  const amount = typeof body.amount === "string" ? body.amount.trim() : String(body.amount ?? "");
  const currency = typeof body.currency === "string" ? body.currency.trim().toUpperCase() : "";
  const name = typeof body.name === "string" ? body.name.trim() : "";
  const message = typeof body.message === "string" ? body.message.trim() : "";
  const createdAt = typeof body.created_at === "string" ? body.created_at : "";
  const status = typeof body.status === "string" ? body.status.trim().toLowerCase() : "";
  if (
    !id || id.length > 160 ||
    !/^(?:0|[1-9]\d*)(?:\.\d{1,4})?$/.test(amount) || !Number.isFinite(Number(amount)) || Number(amount) <= 0 ||
    !/^[A-Z]{3}$/.test(currency) ||
    name.length > 120 || message.length > 1000 ||
    !createdAt || !Number.isFinite(Date.parse(createdAt)) ||
    (status && !["paid", "completed", "succeeded", "success"].includes(status))
  ) return null;
  return { id, amount, currency, name, message, createdAt: new Date(createdAt).toISOString() };
}

async function donations(request, env, source, url) {
  if (!DONATION_SOURCES[source]) return new Response("not found", { status: 404 });
  if (!await authorized(request, env, source)) return json({ error: "unauthorized" }, 401);
  if (!env.DONATIONS) return json({ error: "donation storage is not configured" }, 503);

  if (request.method === "POST") {
    const length = Number(request.headers.get("content-length") ?? 0);
    if (length > 16_384) return json({ error: "payload too large" }, 413);
    const text = await request.text();
    if (text.length > 16_384) return json({ error: "payload too large" }, 413);
    let body;
    try {
      body = JSON.parse(text);
    } catch {
      return json({ error: "invalid JSON" }, 400);
    }
    const event = donation(body);
    if (!event) return json({ error: "invalid donation; see webhook documentation" }, 400);
    const result = await env.DONATIONS.prepare(
      `INSERT OR IGNORE INTO donations
       (source, event_id, amount, currency, name, message, created_at, received_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?)`
    ).bind(source, event.id, event.amount, event.currency, event.name, event.message, event.createdAt, Date.now()).run();
    return json({ accepted: true, duplicate: result.meta.changes === 0 }, result.meta.changes === 0 ? 200 : 201);
  }

  if (request.method === "GET") {
    const after = url.searchParams.get("after") ?? "0";
    const cursor = Number(after);
    if (!/^\d+$/.test(after) || !Number.isSafeInteger(cursor)) {
      return json({ error: "after must be a non-negative integer cursor" }, 400);
    }
    const requestedLimit = Number(url.searchParams.get("limit") ?? 100);
    if (!Number.isSafeInteger(requestedLimit) || requestedLimit < 1) return json({ error: "limit must be a positive integer" }, 400);
    const limit = Math.min(requestedLimit, 100);
    const result = await env.DONATIONS.prepare(
      `SELECT seq, event_id AS id, amount, currency, name, message, created_at
       FROM donations WHERE source = ? AND seq > ? ORDER BY seq LIMIT ?`
    ).bind(source, cursor, limit).all();
    const items = result.results ?? [];
    return json({
      items,
      next_cursor: items.length ? String(items[items.length - 1].seq) : after,
    });
  }

  return new Response("method not allowed", { status: 405, headers: { allow: "GET, POST" } });
}

async function kofiWebhook(request, env) {
  const length = Number(request.headers.get("content-length") ?? 0);
  if (length > 16_384) return json({ error: "payload too large" }, 413);
  const text = await request.text();
  if (text.length > 16_384) return json({ error: "payload too large" }, 413);

  let payload;
  try {
    const form = new URLSearchParams(text);
    payload = JSON.parse(form.get("data") ?? "");
  } catch {
    return json({ error: "invalid Ko-fi webhook payload" }, 400);
  }
  if (!payload || typeof payload !== "object" || Array.isArray(payload)) {
    return json({ error: "invalid Ko-fi webhook payload" }, 400);
  }
  const expected = env[DONATION_SOURCES.kofi];
  if (!expected || !await sameSecret(String(payload.verification_token ?? ""), expected)) {
    return json({ error: "unauthorized" }, 401);
  }

  const type = typeof payload.type === "string" ? payload.type.trim().toLowerCase() : "";
  if (payload.is_test === true || payload.is_test === "true" || type === "test") {
    return json({ accepted: false, ignored: true });
  }
  if (!["donation", "subscription"].includes(type)) {
    return json({ accepted: false, ignored: true });
  }
  const event = donation({
    id: payload.message_id,
    amount: payload.amount,
    currency: payload.currency,
    name: payload.from_name,
    message: payload.message,
    created_at: payload.timestamp,
  });
  if (!event) return json({ error: "invalid Ko-fi donation event" }, 400);
  if (!env.DONATIONS) return json({ error: "donation storage is not configured" }, 503);

  const result = await env.DONATIONS.prepare(
    `INSERT OR IGNORE INTO donations
     (source, event_id, amount, currency, name, message, created_at, received_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?)`
  ).bind("kofi", event.id, event.amount, event.currency, event.name, event.message, event.createdAt, Date.now()).run();
  return json({ accepted: true, duplicate: result.meta.changes === 0 }, result.meta.changes === 0 ? 200 : 201);
}

export default {
  async fetch(req, env) {
    const url = new URL(req.url);
    const [, name, tail] = url.pathname.split("/");
    if (name === "donations") {
      if (!DONATION_SOURCES[tail]) return new Response("not found", { status: 404 });
      if (tail === "kofi" && req.method === "POST") return kofiWebhook(req, env);
      return donations(req, env, tail, url);
    }
    if (req.method !== "POST" || tail !== "token" || !UPSTREAM[name]) return new Response("not found", { status: 404 });
    const { success } = await env.LIMITER.limit({ key: req.headers.get("cf-connecting-ip") ?? "unknown" });
    if (!success) return new Response('{"error":"rate_limited"}', { status: 429, headers: { "retry-after": "60" } });
    const form = new URLSearchParams(await req.text());
    if (!["authorization_code", "refresh_token"].includes(form.get("grant_type"))) {
      return new Response('{"error":"unsupported_grant_type"}', { status: 400 });
    }
    const headers = { "content-type": "application/x-www-form-urlencoded" };
    if (name === "kick") {
      form.set("client_id", env.KICK_CLIENT_ID);
      form.set("client_secret", env.KICK_CLIENT_SECRET);
    } else {
      headers.authorization = "Basic " + btoa(`${env.RESTREAM_CLIENT_ID}:${env.RESTREAM_CLIENT_SECRET}`);
    }
    const r = await fetch(UPSTREAM[name], { method: "POST", headers, body: form });
    return new Response(r.body, { status: r.status, headers: { "content-type": r.headers.get("content-type") ?? "application/json" } });
  },

  async scheduled(_event, env, ctx) {
    ctx.waitUntil(env.DONATIONS.prepare("DELETE FROM donations WHERE received_at < ?").bind(Date.now() - 90 * 24 * 60 * 60 * 1000).run());
  },
};
