// node auth-proxy/test.mjs — checks OAuth proxying and Ko-fi webhook ingestion.
import assert from "node:assert";
import worker from "./index.js";

let allow = true;
const LIMITER = { limit: async () => ({ success: allow }) };
const env = { KICK_CLIENT_ID: "kid", KICK_CLIENT_SECRET: "ks", RESTREAM_CLIENT_ID: "rid", RESTREAM_CLIENT_SECRET: "rs", LIMITER };
let sent;
globalThis.fetch = async (url, init) => ((sent = { url, ...init }), new Response("{}", { status: 200 }));
const post = (path, body, method = "POST") => worker.fetch(new Request(`https://x${path}`, { method, body: method === "POST" ? body : undefined }), env);

assert.equal((await post("/kick/token", "grant_type=authorization_code&code=c")).status, 200);
assert.equal(sent.url, "https://id.kick.com/oauth/token");
assert.equal(sent.body.get("client_secret"), "ks");
assert.equal(sent.body.get("code"), "c");

await post("/restream/token", "grant_type=refresh_token&refresh_token=r");
assert.equal(sent.headers.authorization, "Basic " + btoa("rid:rs"));
assert.equal(sent.body.get("client_secret"), null);

assert.equal((await post("/kick/token", "grant_type=client_credentials")).status, 400);
assert.equal((await post("/twitch/token", "grant_type=refresh_token")).status, 404);
assert.equal((await post("/kick/token", "", "GET")).status, 404);
allow = false;
sent = undefined;
assert.equal((await post("/kick/token", "grant_type=refresh_token&refresh_token=r")).status, 429);
assert.equal(sent, undefined); // limited requests never reach upstream

const rows = [];
let seq = 0;
const DONATIONS = {
  prepare(query) {
    return {
      bind(...values) {
        return {
          async run() {
            const [source, event_id, amount, currency, name, message, created_at] = values;
            if (rows.some(row => row.source === source && row.event_id === event_id)) return { meta: { changes: 0 } };
            rows.push({ seq: ++seq, source, event_id, id: event_id, amount, currency, name, message, created_at });
            return { meta: { changes: 1 } };
          },
          async all() {
            const [source, after, limit] = values;
            return {
              results: rows.filter(row => row.source === source && row.seq > after).sort((a, b) => a.seq - b.seq).slice(0, limit),
            };
          },
        };
      },
    };
  },
};
const donationsEnv = {
  ...env,
  DONATIONS,
  KOFI_WEBHOOK_TOKEN: "kofi-token",
  ZELLE_WEBHOOK_TOKEN: "zelle-token",
};
const donationRequest = (path, method, token, body) =>
  worker.fetch(new Request(`https://x/donations/${path}`, {
    method,
    headers: method === "GET"
      ? { authorization: `Bearer ${token}` }
      : { "content-type": "application/x-www-form-urlencoded" },
    body: method === "POST" ? new URLSearchParams({ data: JSON.stringify(body) }) : undefined,
  }), donationsEnv);
const event = {
  verification_token: "kofi-token",
  message_id: "event-1",
  type: "Donation",
  amount: "12.34",
  currency: "USD",
  from_name: "Donor",
  message: "Thanks",
  timestamp: "2026-12-13T21:00:00Z",
};

assert.equal((await donationRequest("kofi", "POST", "wrong", { ...event, verification_token: "wrong" })).status, 401);
assert.equal((await donationRequest("kofi", "POST", "kofi-token", { ...event, amount: "0" })).status, 400);
assert.equal((await donationRequest("kofi", "POST", "kofi-token", { ...event, type: "Shop Order" })).status, 200);
assert.equal((await donationRequest("kofi", "POST", "kofi-token", { ...event, is_test: true })).status, 200);
assert.equal((await donationRequest("kofi", "POST", "kofi-token", event)).status, 201);
assert.equal((await donationRequest("kofi", "POST", "kofi-token", event)).status, 200);
assert.equal((await donationRequest("cashapp", "POST", "kofi-token", event)).status, 404);
assert.equal((await donationRequest("kofi?after=0&limit=1", "GET", "wrong")).status, 401);
let response = await donationRequest("kofi?after=0&limit=1", "GET", "kofi-token");
assert.equal(response.status, 200);
let feed = await response.json();
assert.equal(feed.items.length, 1);
assert.equal(feed.items[0].id, "event-1");
assert.equal(feed.next_cursor, "1");
assert.equal((await donationRequest("kofi?after=not-a-cursor", "GET", "kofi-token")).status, 400);
assert.equal((await donationRequest("kofi?after=0&limit=NaN", "GET", "kofi-token")).status, 400);

const zelleEvent = {
  id: "zelle-event-1",
  amount: "8.50",
  currency: "USD",
  name: "Donor",
  message: "Thanks",
  created_at: "2026-12-13T21:00:00Z",
  status: "completed",
};
const zelleRequest = (method, token, body) =>
  worker.fetch(new Request(`https://x/donations/zelle${method === "GET" ? "?after=0" : ""}`, {
    method,
    headers: { authorization: `Bearer ${token}`, ...(body ? { "content-type": "application/json" } : {}) },
    body: body ? JSON.stringify(body) : undefined,
  }), donationsEnv);
assert.equal((await zelleRequest("POST", "wrong", zelleEvent)).status, 401);
assert.equal((await zelleRequest("POST", "zelle-token", { ...zelleEvent, amount: "0" })).status, 400);
assert.equal((await zelleRequest("POST", "zelle-token", zelleEvent)).status, 201);
assert.equal((await zelleRequest("POST", "zelle-token", zelleEvent)).status, 200);
response = await zelleRequest("GET", "zelle-token");
assert.equal(response.status, 200);
feed = await response.json();
assert.equal(feed.items.length, 1);
assert.equal(feed.items[0].id, "zelle-event-1");
console.log("ok");
