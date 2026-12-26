// CrowdHawk server (Cloudflare Worker + D1).
// An owner marks exits, stairs and corridors on floor pictures. Staff close an exit, and every visitor's way out changes.
//   * visitors see only a map that a named person approved. Editing the draft never changes it;
//   * closing an exit works at once, for every staff member, whether or not the place pays;
//   * a visitor is never asked who they are, unless the owner made the map private for the people who work there;
//   * a report from a visitor never changes anyone else's way out. A staff member looks first;
//   * nothing is sent to any AI model. If that ever changes, it must pass the Hawk prompt-injection guard first.
import {cleanMap, check, nameOf} from "../route.js";

export const DAY = 86400000;
export const FREE = {floors: 2, spots: 10, staff: 2, pro: false};          // staff counts the owner
export const PRO = {floors: 12, spots: 300, staff: 25, pro: true};         // pro: also the API
export const PLANS = {month: {usd: 9.99, inr: 928, price: "pri_01maryndpy7z9eta7bmqsm5j8c", days: 31}, year: {usd: 99, inr: 9194, price: "pri_01maryq96n8frj7v6cdemrr17p", days: 366}};
const CLIENT_ID = "515574244705-b6mcjm9l94vfh5kbv5n8vfdqucpcuusj.apps.googleusercontent.com"; // Google sign-in for the Hawk apps. Public.
const SESSION_DAYS = 30, GRACE = 2 * DAY, IMAGE_MAX = 900000, IMAGES = 40;
export const API = {keys: 3, perMinute: 60, perDay: 5000};
export const MEMBERS = 500, MEMBER_DAYS = 7;                                // a company sign-in is asked for again after this, so someone who left loses the map
export const REPORTS = {blocked: "blocked", locked: "locked", wrong: "not like the map"};

const clip = (s, n) => (typeof s === "string" ? s : "").replace(/[\u0000-\u001F\u007F\u200B-\u200F\u202A-\u202E\u2066-\u2069]/g, " ").replace(/\s+/g, " ").trim().slice(0, n);
const enc = new TextEncoder();
const b64u = bytes => btoa(String.fromCharCode(...bytes)).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
const unb64u = s => Uint8Array.from(atob(s.replace(/-/g, "+").replace(/_/g, "/") + "=".repeat((4 - s.length % 4) % 4)), c => c.charCodeAt(0));
const bytes = n => crypto.getRandomValues(new Uint8Array(n));
export const newId = () => Array.from(bytes(12), x => x.toString(16).padStart(2, "0")).join("");
const newCode = () => Array.from(bytes(8), x => "23456789abcdefghjkmnpqrstuvwxyz"[x % 31]).join("");
const isEmail = e => /^[^\s@,;<>"]{1,64}@[^\s@,;<>"]+\.[^\s@,;<>"]{2,}$/.test(e) && e.length <= 120;
class HttpError extends Error { constructor(status, msg, more) { super(msg); this.status = status; this.more = more; } }
const fail = (status, msg, more) => { throw new HttpError(status, msg, more); };

// ---------- Google sign-in check ----------
const ISSUERS = new Set(["accounts.google.com", "https://accounts.google.com"]);
const JWKS_URL = "https://www.googleapis.com/oauth2/v3/certs";
let jwksCache = {at: 0, keys: null};
async function googleKeys(fetchFn, now) {
  if (jwksCache.keys && now - jwksCache.at < 3600_000) return jwksCache.keys;
  const r = await fetchFn(JWKS_URL);
  if (!r.ok) throw new Error("could not load Google's keys");
  jwksCache = {at: now, keys: (await r.json()).keys};
  return jwksCache.keys;
}
export async function verifyGoogleToken(token, clientId, {fetchFn = fetch, now = Date.now()} = {}) {
  const parts = String(token || "").split(".");
  if (parts.length !== 3) throw new Error("not a token");
  const header = JSON.parse(new TextDecoder().decode(unb64u(parts[0])));
  const claims = JSON.parse(new TextDecoder().decode(unb64u(parts[1])));
  if (header.alg !== "RS256") throw new Error("wrong algorithm");
  const jwk = (await googleKeys(fetchFn, now)).find(k => k.kid === header.kid);
  if (!jwk) throw new Error("unknown key");
  const key = await crypto.subtle.importKey("jwk", {kty: "RSA", n: jwk.n, e: jwk.e, alg: "RS256", ext: true},
    {name: "RSASSA-PKCS1-v1_5", hash: "SHA-256"}, false, ["verify"]);
  const ok = await crypto.subtle.verify("RSASSA-PKCS1-v1_5", key, unb64u(parts[2]), enc.encode(parts[0] + "." + parts[1]));
  if (!ok) throw new Error("bad signature");
  if (!ISSUERS.has(claims.iss)) throw new Error("wrong issuer");
  if (claims.aud !== clientId) throw new Error("token is for another app");
  const t = Math.floor(now / 1000);
  if (!(claims.exp > t) || !(claims.iat <= t + 300)) throw new Error("token expired");
  if (!claims.sub) throw new Error("no account id");
  return {sub: String(claims.sub), email: claims.email_verified === true ? String(claims.email || "").toLowerCase() : "", hd: String(claims.hd || "").toLowerCase().slice(0, 120)};
}

async function hmac(secret, text) {
  const k = await crypto.subtle.importKey("raw", enc.encode(secret), {name: "HMAC", hash: "SHA-256"}, false, ["sign"]);
  return new Uint8Array(await crypto.subtle.sign("HMAC", k, enc.encode(text)));
}
export async function userIdFor(sub, salt) {
  return "u_" + Array.from((await hmac(salt, "google:" + sub)).slice(0, 16), x => x.toString(16).padStart(2, "0")).join("");
}
export async function makeSession(payload, secret) {
  const body = b64u(enc.encode(JSON.stringify(payload)));
  return body + "." + b64u(await hmac(secret, body));
}
export async function readSession(token, secret, now = Date.now()) {
  const [body, sig] = String(token || "").split(".");
  if (!body || !sig) return null;
  const want = b64u(await hmac(secret, body));
  if (want.length !== sig.length) return null;
  let diff = 0;
  for (let i = 0; i < want.length; i++) diff |= want.charCodeAt(i) ^ sig.charCodeAt(i);
  if (diff) return null;
  try {
    const p = JSON.parse(new TextDecoder().decode(unb64u(body)));
    return p && p.exp > now && typeof p.u === "string" ? p : null;
  } catch { return null; }
}

// Secrets: taken from the Worker's settings if set there, otherwise made once and kept in the database.
let secretCache = null;
export async function secrets(env) {
  if (env.SESSION_SECRET && env.ID_SALT) return {session: env.SESSION_SECRET, salt: env.ID_SALT};
  if (secretCache) return secretCache;
  const rand = () => { const a = new Uint8Array(32); crypto.getRandomValues(a); return b64u(a); };
  for (const k of ["session_secret", "id_salt"]) {
    await env.DB.prepare("INSERT OR IGNORE INTO settings (key, value) VALUES (?, ?)").bind(k, rand()).run();
  }
  const get = async k => (await env.DB.prepare("SELECT value FROM settings WHERE key = ?").bind(k).first()).value;
  secretCache = {session: env.SESSION_SECRET || await get("session_secret"), salt: env.ID_SALT || await get("id_salt")};
  return secretCache;
}

// Checks Paddle's signature: header "ts=...;h1=...", HMAC-SHA256 of "ts:body" with the notification secret.
export async function verifyPaddle(raw, header, secret, now = Date.now()) {
  const parts = String(header || "").split(";").map(p => p.split("="));
  const ts = (parts.find(p => p[0] === "ts") || [])[1];
  const sigs = parts.filter(p => p[0] === "h1").map(p => p[1] || "");
  if (!ts || !sigs.length || Math.abs(now / 1000 - Number(ts)) > 300) return false;
  const want = Array.from(await hmac(secret, ts + ":" + raw), x => x.toString(16).padStart(2, "0")).join("");
  return sigs.some(sig => {
    if (sig.length !== want.length) return false;
    let diff = 0;
    for (let i = 0; i < want.length; i++) diff |= want.charCodeAt(i) ^ sig.charCodeAt(i);
    return !diff;
  });
}


// ---------- small helpers ----------
const one = (db, sql, ...a) => db.prepare(sql).bind(...a).first();
const all = async (db, sql, ...a) => (await db.prepare(sql).bind(...a).all()).results || [];
const run = async (db, sql, ...a) => (await db.prepare(sql).bind(...a).run()).meta.changes;

const isPro = (p, now) => p.pro_until > now;
const planOf = (p, now) => (isPro(p, now) ? PRO : FREE);
const selling = env => !!env.PADDLE_WEBHOOK_SECRET && Object.values(PLANS).every(p => p.price);   // without these nobody's payment could be confirmed

// Counts something and says whether it is still under the limit.
async function under(db, k, max, ends) {
  const r = await one(db, "INSERT INTO hits (k, n, ends) VALUES (?,1,?) ON CONFLICT (k) DO UPDATE SET n = n + 1 RETURNING n", k, ends);
  return r.n <= max;
}
const sha = async text => Array.from(new Uint8Array(await crypto.subtle.digest("SHA-256", enc.encode(text))), x => x.toString(16).padStart(2, "0")).join("");
const perMinute = new Map();
const asObject = b => (b && typeof b === "object" && !Array.isArray(b) ? b : {});
const OWNED = ["images", "log", "api_keys", "staff", "members", "reports"];         // everything that goes when a place goes
const KINDS = {jpeg: [0xff, 0xd8, 0xff], png: [0x89, 0x50, 0x4e, 0x47], webp: [0x52, 0x49, 0x46, 0x46]};

async function route(req, env, deps) {
  const url = new URL(req.url), path = url.pathname.replace(/\/+$/, "") || "/", method = req.method, db = env.DB, now = deps.now ? deps.now() : Date.now();
  const body = ["POST", "PATCH", "PUT", "DELETE"].includes(method) ? asObject(await req.json().catch(() => ({}))) : {};
  let m;
  if (path === "/health") return {ok: true};
  if (path === "/plans" && method === "GET") {
    const india = (req.headers.get("CF-IPCountry") || req.cf?.country) === "IN";
    return {on: selling(env), currency: india ? "INR" : "USD", free: FREE, pro: PRO, plans: Object.entries(PLANS).map(([k, p]) => ({kind: k, usd: p.usd, inr: p.inr, priceId: p.price}))};
  }

  const signedIn = async () => {
    const s = await readSession((req.headers.get("Authorization") || "").replace(/^Bearer\s+/i, ""), (await secrets(env)).session, now);
    return s && one(db, "SELECT * FROM users WHERE id = ?", s.u);
  };
  // A private map opens only for the owner, staff, people on the owner's list, and the company's own Google accounts.
  // While "Leave now" is on it opens for everyone who has the code: getting out matters more than keeping the plan private.
  const mayOpen = async p => {
    if (!p.priv) return false;
    const u = await signedIn();
    if (u) {
      if (p.owner === u.id || await one(db, "SELECT 1 AS x FROM staff WHERE place_id = ?1 AND email = ?2 UNION SELECT 1 FROM members WHERE place_id = ?1 AND email = ?2", p.id, u.email)) return false;
      // hd is set by Google only for accounts the company itself runs, and it goes when the company closes the account.
      if (p.domain && u.hd === p.domain) { if (now - u.last_seen < MEMBER_DAYS * DAY) return false; if (!p.alarm) fail(401, "Sign in again to open this map.", {private: true}); }
    }
    if (p.alarm) return true;
    if (!u) fail(401, "This map is only for people who work here. Sign in to open it.", {private: true});
    fail(403, "This account can't open this map. Use your work account, or ask the person who looks after the building to add you.", {private: true});
  };

  // ----- visitors: no sign-in unless the map is private. Who scanned, and where, isn't stored -----
  if ((m = path.match(/^\/p\/([a-z0-9]{8})(\/now)?$/)) && method === "GET") {
    const p = await one(db, `SELECT id, owner, priv, domain, name, live_at, approver, closed, alarm, v${m[2] ? "" : ", live"} FROM places WHERE code = ? AND live_at IS NOT NULL`, m[1]);
    if (!p) fail(404, "This map isn't in use. Follow the exit signs and ask staff.");
    const guest = await mayOpen(p), live = {v: p.v, at: now, closed: JSON.parse(p.closed), alarm: !!p.alarm, priv: !!p.priv, guest};
    return m[2] ? {...live, map: p.live_at} : {...live, name: p.name, map: JSON.parse(p.live), published: p.live_at, approver: p.approver};
  }

  // Someone saw a blocked way. It changes nobody else's way out: a staff member looks first. Only fixed choices, no typed text.
  if ((m = path.match(/^\/p\/([a-z0-9]{8})\/report$/)) && method === "POST") {
    const p = await one(db, "SELECT id, owner, priv, domain, alarm, live, closed FROM places WHERE code = ? AND live_at IS NOT NULL", m[1]);
    if (!p) fail(404, "This map isn't in use. Tell a staff member.");
    await mayOpen(p);
    const kind = String(body.kind), pt = JSON.parse(p.live).points.find(x => x.id === body.point);
    if (!Object.hasOwn(REPORTS, kind) || !pt || pt.t === "spot" || (pt.t === "path" && !pt.n)) fail(400, "Choose what is wrong, and where.");
    if (kind !== "wrong" && JSON.parse(p.closed).includes(pt.id)) return {ok: true, closed: true};
    // A whole office can share one internet address, so the limit per address is generous. Only a scrambled form is kept, until the limit ends.
    const slot = Math.floor(now / 600000), ip = req.headers.get("CF-Connecting-IP") || "", who = b64u((await hmac((await secrets(env)).salt, `report:${slot}:${ip}`)).slice(0, 12));
    if (!(await under(db, `rep:${p.id}:${who}`, 30, now + 1200000)) || !(await under(db, `rep:${p.id}:${slot}`, 300, now + 1200000))) fail(429, "Many reports came in just now. Tell a staff member directly.");
    await run(db, "INSERT INTO reports (id, place_id, point, kind, n, first, last) VALUES (?1,?2,?3,?4,1,?5,?5) ON CONFLICT (place_id, point, kind) DO UPDATE SET n = n + 1, last = excluded.last", newId(), p.id, pt.id, kind, now);
    return {ok: true};
  }
  const reportsOf = async (id, live) => {
    const rows = live ? await all(db, "SELECT id, point, kind, n, first, last FROM reports WHERE place_id = ? ORDER BY last DESC, rowid DESC LIMIT 50", id) : [];
    if (!rows.length) return [];
    const on = new Set(JSON.parse(live).points.map(x => x.id)); return rows.filter(r => on.has(r.point));
  };

  // Changes what is closed in one statement, so two people closing two exits at once can't undo each other.
  const setClosed = async (p, id, on, who) => {
    const pt = p.live && JSON.parse(p.live).points.find(x => x.id === id);
    if (!pt) fail(404, "That point isn't on the published map.");
    if (pt.t === "spot") fail(400, "A QR code spot can't be closed. Close the exit, the stairs or the corridor.");
    const n = await run(db, on ? "UPDATE places SET closed = json_insert(closed, '$[#]', ?1), v = v + 1 WHERE id = ?2 AND NOT EXISTS (SELECT 1 FROM json_each(closed) WHERE value = ?1)"
      : "UPDATE places SET closed = (SELECT json_group_array(value) FROM json_each(places.closed) WHERE value <> ?1), v = v + 1 WHERE id = ?2 AND EXISTS (SELECT 1 FROM json_each(closed) WHERE value = ?1)", id, p.id);
    if (on) await run(db, "DELETE FROM reports WHERE place_id = ? AND point = ? AND kind <> 'wrong'", p.id, id);       // dealt with
    if (n) await note(p.id, who, `${on ? "Closed" : "Opened"} ${nameOf(pt)} (${JSON.parse(p.live).floors.find(f => f.id === pt.f).name})`);
  };
  const setAlarm = async (p, on, who) => {
    if (!p.live) fail(409, "Publish the map first.");
    if (await run(db, "UPDATE places SET alarm = ?, v = v + 1 WHERE id = ? AND alarm <> ?", on ? 1 : 0, p.id, on ? 1 : 0)) await note(p.id, who, on ? "Told visitors to leave now" : "Ended “Leave now”");
  };
  const note = (id, who, what) => run(db, "INSERT INTO log (id, place_id, at, who, what) VALUES (?,?,?,?,?)", newId(), id, now, clip(who, 120), clip(what, 160));

  // ----- the API, for the building's own systems -----
  if (path.startsWith("/v1/")) {
    if (req.headers.get("Origin")) fail(403, "Call the API from your server, not from a web page. A key in a web page can be copied by anyone.");
    const key = (req.headers.get("Authorization") || "").replace(/^Bearer\s+/i, "");
    const k = /^chk_[A-Za-z0-9_-]{43}$/.test(key) && await one(db, "SELECT k.id AS key_id, k.name AS key_name, k.last_used, p.* FROM api_keys k JOIN places p ON p.id = k.place_id WHERE k.hash = ?", await sha(key));
    if (!k) fail(401, "This API key isn't right, or it was cancelled.");
    if (!isPro(k, now)) fail(403, "The API is part of CrowdHawk Pro.");
    const slot = Math.floor(now / 60000), had = perMinute.get(k.id), count = had?.slot === slot ? had.n + 1 : 1;
    if (perMinute.size > 5000) perMinute.clear();
    perMinute.set(k.id, {slot, n: count});
    const p = path.slice(3), acts = p.match(/^\/points\/([a-z0-9]{4,12})\/(close|open)$/), closing = (acts && acts[2] === "close") || (p === "/leave-now" && body.on === true);
    if (!closing) {                                            // a warning is never turned away for being one call too many
      if (count > API.perMinute) fail(429, `Up to ${API.perMinute} calls a minute. Wait a minute, then try again.`);
      if (!(await under(db, `api:${k.id}:${new Date(now).toISOString().slice(0, 10)}`, API.perDay, now + 2 * DAY))) fail(429, `Up to ${API.perDay} calls a day. The count starts again at midnight UTC.`);
    } else if (count > 600) fail(429, "Too many calls. Wait a minute.");
    if (now - (k.last_used || 0) > 3600000) await run(db, "UPDATE api_keys SET last_used = ? WHERE id = ?", now, k.key_id);
    const who = "API: " + k.key_name, state = async () => {
      const r = await one(db, "SELECT name, live, closed, alarm FROM places WHERE id = ?", k.id), map = r.live && JSON.parse(r.live), shut = new Set(JSON.parse(r.closed));
      return {place: r.name, leave_now: !!r.alarm, points: map ? map.points.filter(x => !["spot", "path"].includes(x.t) || shut.has(x.id)).map(x => ({id: x.id, type: x.t, name: nameOf(x), floor: map.floors.find(f => f.id === x.f).name, closed: shut.has(x.id)})) : [],
        reports: (await reportsOf(k.id, r.live)).map(x => ({point: x.point, name: nameOf(map.points.find(y => y.id === x.point)), problem: x.kind, times: x.n, first: x.first, last: x.last}))};
    };
    if (p === "/place" && method === "GET") return state();
    if (acts && method === "POST") { await setClosed(k, acts[1], acts[2] === "close", who); return state(); }
    if (p === "/leave-now" && method === "POST") { if (typeof body.on !== "boolean") fail(400, "Send on as true or false."); await setAlarm(k, body.on, who); return state(); }
    fail(404, "There is no such address in the API.");
  }

  // ----- staff: Google sign-in -----
  const sec = await secrets(env);
  if (path === "/auth/google" && method === "POST") {
    let c;
    try { c = await (deps.verify || verifyGoogleToken)(body.credential, env.GOOGLE_CLIENT_ID || CLIENT_ID, {now}); } catch { fail(401, "Google sign-in didn't work. Try again."); }
    if (!c.email) fail(401, "This Google account has no confirmed email address.");
    const u = await userIdFor(c.sub, sec.salt);
    await run(db, "INSERT INTO users (id, email, created, last_seen, hd) VALUES (?,?,?,?,?) ON CONFLICT (id) DO UPDATE SET email = excluded.email, last_seen = excluded.last_seen, hd = excluded.hd", u, c.email, now, now, c.hd || "");
    return {token: await makeSession({u, exp: now + SESSION_DAYS * DAY}, sec.session)};
  }
  const me = await signedIn();
  if (!me) fail(401, "Sign in with Google first.");
  const admin = String(env.ADMIN_EMAILS || "chetan.vs9202@gmail.com").toLowerCase().split(",").map(s => s.trim()).includes(me.email);

  // The owner, or someone whose email the owner added. Staff keep their access if Pro ends, because they may need to close an exit.
  const placeFor = async (id, ownerOnly) => {
    const p = await one(db, "SELECT * FROM places WHERE id = ?", id);
    if (p && p.owner === me.id) return p;
    if (!p || !(await one(db, "SELECT 1 AS x FROM staff WHERE place_id = ? AND email = ?", id, me.email))) fail(403, "You don't have access to this place.");
    if (ownerOnly) fail(403, "Only the owner can change this.");
    return p;
  };
  const again = id => one(db, "SELECT * FROM places WHERE id = ?", id);
  const describe = async p => {
    const mine = p.owner === me.id;
    return {id: p.id, code: p.code, name: p.name, owner: mine, pro: isPro(p, now), proUntil: isPro(p, now) ? p.pro_until : 0, limits: planOf(p, now),
      live: p.live ? JSON.parse(p.live) : null, published: p.live_at || 0, approver: p.approver, closed: JSON.parse(p.closed), alarm: !!p.alarm, v: p.v, priv: !!p.priv, domain: mine ? p.domain : undefined, reports: await reportsOf(p.id, p.live),
      draft: mine ? JSON.parse(p.draft) : undefined, rev: mine ? p.rev : undefined, changed: mine ? p.draft !== p.live : undefined,
      log: await all(db, "SELECT at, who, what FROM log WHERE place_id = ? ORDER BY at DESC, rowid DESC LIMIT 30", p.id),
      keys: mine ? await all(db, "SELECT id, name, tail, created, last_used AS used FROM api_keys WHERE place_id = ? ORDER BY created", p.id) : undefined,
      staff: mine ? (await all(db, "SELECT email FROM staff WHERE place_id = ? ORDER BY created, email", p.id)).map(s => s.email) : undefined};
  };
  if (path === "/me" && method === "GET") {
    const rows = await all(db, "SELECT * FROM places WHERE owner = ? OR id IN (SELECT place_id FROM staff WHERE email = ?) ORDER BY owner = ? DESC, name", me.id, me.email, me.id);
    return {email: me.email, places: await Promise.all(rows.map(describe)), selling: selling(env), alerts: admin ? await all(db, "SELECT id, at, detail FROM alerts ORDER BY at DESC LIMIT 20") : undefined};
  }
  if (path === "/me" && method === "DELETE") {
    const p = await one(db, "SELECT * FROM places WHERE owner = ?", me.id);
    if (p) {
      if (await one(db, "SELECT 1 AS x FROM subs WHERE place_id = ? AND status = 'active' AND ends > ?", p.id, now)) fail(409, "Cancel CrowdHawk Pro first, from the link in Paddle's email. Then you can delete this, so you aren't charged again.");
      for (const t of OWNED) await run(db, `DELETE FROM ${t} WHERE place_id = ?`, p.id);
      await run(db, "DELETE FROM places WHERE id = ?", p.id);
    }
    await run(db, "DELETE FROM staff WHERE email = ?", me.email); await run(db, "DELETE FROM members WHERE email = ?", me.email); await run(db, "DELETE FROM users WHERE id = ?", me.id);
    return {ok: true};
  }
  if ((m = path.match(/^\/alerts\/([a-f0-9]{24})$/)) && method === "DELETE") { if (!admin) fail(403, "Owner only."); await run(db, "DELETE FROM alerts WHERE id = ?", m[1]); return {ok: true}; }
  if (path === "/places" && method === "POST") {
    const name = clip(body.name, 60); if (!name) fail(400, "Type the name of your place.");
    const id = newId(), n = await run(db, "INSERT INTO places (id, code, owner, name, created, draft) SELECT ?,?,?,?,?,? WHERE NOT EXISTS (SELECT 1 FROM places WHERE owner = ?)", id, newCode(), me.id, name, now, JSON.stringify({floors: [], points: [], paths: []}), me.id);
    if (!n) fail(409, "You already have a place. Rename it in Settings.");
    return describe(await again(id));
  }
  if (!(m = path.match(/^\/places\/([a-f0-9]{24})(?:\/([a-z-]+)(?:\/([a-z0-9]{4,24}))?)?$/))) fail(404, "Not found.");
  const [, pid, what, arg] = m;
  if (!what && method === "GET") return describe(await placeFor(pid));
  if (!what && method === "PATCH") { const p = await placeFor(pid, true), name = clip(body.name, 60); if (!name) fail(400, "Type the name of your place."); await run(db, "UPDATE places SET name = ?, v = v + 1 WHERE id = ?", name, p.id); return describe(await again(p.id)); }

  // ----- the map -----
  if (what === "images" && method === "POST") {
    const p = await placeFor(pid, true), d = String(body.data || "").match(/^data:image\/(jpeg|png|webp);base64,([A-Za-z0-9+/]+=*)$/);
    if (!d) fail(400, "Use a JPG, PNG or WebP picture.");
    if (d[2].length > IMAGE_MAX) fail(413, "This picture is too big.");
    if (!KINDS[d[1]].every((b, i) => atob(d[2].slice(0, 8)).charCodeAt(i) === b)) fail(400, "This file isn't a picture.");
    if (!(await under(db, `img:${p.id}:${new Date(now).toISOString().slice(0, 10)}`, 60, now + 2 * DAY))) fail(429, "That's a lot of pictures for one day. Try again tomorrow.");
    const used = (p.draft + (p.live || "")).match(/[a-f0-9]{24}/g) || [];
    if ((await one(db, "SELECT COUNT(*) AS n FROM images WHERE place_id = ?", p.id)).n >= IMAGES) await run(db, `DELETE FROM images WHERE place_id = ? AND at < ? AND id NOT IN (SELECT value FROM json_each(?))`, p.id, now - 3600000, JSON.stringify(used));
    const id = newId(); await run(db, "INSERT INTO images (id, place_id, kind, data, at) VALUES (?,?,?,?,?)", id, p.id, d[1], d[2], now);
    return {id};
  }
  if (what === "draft" && method === "PUT") {
    const p = await placeFor(pid, true), map = cleanMap(body.map), lim = planOf(p, now);
    if (!map) fail(400, "This map couldn't be saved. Reload the page and try again.");
    const more = isPro(p, now) ? "" : ` CrowdHawk Pro allows ${PRO.floors} floors and ${PRO.spots} QR code spots.`;
    if (map.floors.length > lim.floors) fail(409, `You can have up to ${lim.floors} floors.` + more);
    if (map.points.filter(x => x.t === "spot").length > lim.spots) fail(409, `You can have up to ${lim.spots} QR code spots.` + more);
    const mine = new Set((await all(db, "SELECT id FROM images WHERE place_id = ?", p.id)).map(x => x.id));
    for (const f of map.floors) if (f.img && !mine.has(f.img)) f.img = "";
    if (!(await run(db, "UPDATE places SET draft = ?, rev = rev + 1 WHERE id = ? AND rev = ?", JSON.stringify(map), p.id, Number(body.rev)))) fail(409, "This map was changed in another window. Reload to get the latest.");
    return {rev: p.rev + 1, changed: JSON.stringify(map) !== p.live, problems: check(map)};
  }
  if (what === "publish" && method === "POST") {
    const p = await placeFor(pid, true), map = JSON.parse(p.draft), approver = clip(body.approver, 80);
    if (Number(body.rev) !== p.rev) fail(409, "This map was changed in another window. Reload to get the latest.");
    if (approver.length < 3 || body.checked !== true) fail(400, "Type the name of the fire safety officer or responsible person who checked this map, and tick the box.");
    const bad = check(map).find(x => x.level === "stop"); if (bad) fail(409, bad.text);
    const lim = planOf(p, now); if (map.floors.length > lim.floors || map.points.filter(x => x.t === "spot").length > lim.spots) fail(409, "This map is bigger than the free plan allows. The map visitors see now stays as it is.");
    // What is closed stays closed, as long as the point is still on the map.
    await run(db, "UPDATE places SET live = draft, live_at = ?2, approver = ?3, v = v + 1, closed = (SELECT json_group_array(value) FROM json_each(places.closed) WHERE value IN (SELECT value FROM json_each(?4))) WHERE id = ?1 AND rev = ?5", p.id, now, approver, JSON.stringify(map.points.map(x => x.id)), p.rev);
    await run(db, "DELETE FROM reports WHERE place_id = ? AND point NOT IN (SELECT value FROM json_each(?))", p.id, JSON.stringify(map.points.map(x => x.id)));
    await note(p.id, me.email, `Published the map, checked by ${approver}`);
    return describe(await again(p.id));
  }
  if (what === "points" && method === "POST") { const p = await placeFor(pid); await setClosed(p, arg, body.closed === true, me.email); return describe(await again(p.id)); }
  if (what === "alarm" && method === "POST") { const p = await placeFor(pid); await setAlarm(p, body.on === true, me.email); return describe(await again(p.id)); }

  if (what === "reports" && method === "DELETE") {               // a person looked, and nothing needs closing
    const p = await placeFor(pid), r = await one(db, "DELETE FROM reports WHERE id = ? AND place_id = ? RETURNING point, kind", arg || "", p.id), pt = r && p.live && JSON.parse(p.live).points.find(x => x.id === r.point);
    if (pt) await note(p.id, me.email, `Checked a report: ${nameOf(pt)} (${REPORTS[r.kind]})`);
    return describe(await again(p.id));
  }

  // ----- who may open the map -----
  if (what === "access" && method === "POST") {
    const p = await placeFor(pid, true), on = body.priv === true, domain = clip(body.domain, 120).toLowerCase().replace(/^@/, "");
    if (on && !p.priv && !isPro(p, now)) fail(409, "Private maps are part of CrowdHawk Pro.");
    if (on && !p.priv && body.allowed !== true) fail(400, "Tick the box to say you're allowed to map this building.");
    if (domain && !/^([a-z0-9-]{1,63}\.)+[a-z]{2,24}$/.test(domain)) fail(400, "Type a company domain, such as example.com.");
    if (["gmail.com", "googlemail.com"].includes(domain)) fail(400, "Anyone can have a Gmail address. Type your company's own domain, or add people one by one.");
    await run(db, "UPDATE places SET priv = ?, domain = ?, v = v + 1 WHERE id = ?", on ? 1 : 0, on ? domain : p.domain, p.id);
    if (on !== !!p.priv) await note(p.id, me.email, on ? "Made the map private, and confirmed they may map this building" : "Made the map open to everyone with a QR code");
    else if (on && domain !== p.domain) await note(p.id, me.email, domain ? `Let everyone at ${domain} open the map` : "Stopped the company sign-in");
    return describe(await again(p.id));
  }
  if (what === "members" && ["GET", "POST", "DELETE"].includes(method)) {
    const p = await placeFor(pid, true); let bad = [];
    if (method === "DELETE") await run(db, "DELETE FROM members WHERE place_id = ? AND email = ?", p.id, clip(body.email, 120).toLowerCase());
    if (method === "POST") {
      if (!isPro(p, now)) fail(409, "Private maps are part of CrowdHawk Pro.");
      const list = [...new Set(String(body.emails || "").toLowerCase().split(/[\s,;]+/).filter(Boolean))], good = list.filter(isEmail); bad = list.filter(e => !isEmail(e)).slice(0, 5).map(e => clip(e, 60));
      if (!good.length) fail(400, "Check the email addresses.");
      const had = (await one(db, "SELECT COUNT(*) AS n FROM members WHERE place_id = ?1 AND email NOT IN (SELECT value FROM json_each(?2))", p.id, JSON.stringify(good))).n;
      if (had + good.length > MEMBERS) fail(409, `You can add up to ${MEMBERS} people one by one. For more, use your company's domain.`);
      await run(db, "INSERT OR IGNORE INTO members (place_id, email, created) SELECT ?1, value, ?2 FROM json_each(?3)", p.id, now, JSON.stringify(good));
    }
    return {members: (await all(db, "SELECT email FROM members WHERE place_id = ? ORDER BY email", p.id)).map(x => x.email), max: MEMBERS, bad};
  }

  // ----- people, keys and payment -----
  if (what === "staff" && (method === "POST" || method === "DELETE")) {
    const p = await placeFor(pid, true), email = clip(body.email, 120).toLowerCase(), max = planOf(p, now).staff;
    if (!isEmail(email)) fail(400, "Check the email address.");
    if (method === "DELETE") await run(db, "DELETE FROM staff WHERE place_id = ? AND email = ?", p.id, email);
    else {
      if (email === me.email) fail(400, "That's you. You already have access.");
      const n = await run(db, "INSERT OR IGNORE INTO staff (place_id, email, created) SELECT ?,?,? WHERE (SELECT COUNT(*) FROM staff WHERE place_id = ?) < ?", p.id, email, now, p.id, max - 1);
      if (!n && !(await one(db, "SELECT 1 AS x FROM staff WHERE place_id = ? AND email = ?", p.id, email))) fail(409, isPro(p, now) ? `You can have up to ${max} people, with you.` : `The free plan is for ${FREE.staff} people, with you. CrowdHawk Pro is for ${PRO.staff}.`);
    }
    return describe(p);
  }
  if (what === "keys" && method === (arg ? "DELETE" : "POST")) {
    const p = await placeFor(pid, true); let key;
    if (arg) await run(db, "DELETE FROM api_keys WHERE id = ? AND place_id = ?", arg, p.id);
    else {
      if (!isPro(p, now)) fail(409, "The API is part of CrowdHawk Pro.");
      key = "chk_" + b64u(bytes(32));                          // shown once; only its fingerprint is kept
      if (!(await run(db, "INSERT INTO api_keys (id, place_id, name, hash, tail, created) SELECT ?,?,?,?,?,? WHERE (SELECT COUNT(*) FROM api_keys WHERE place_id = ?) < ?", newId(), p.id, clip(body.name, 40) || "My system", await sha(key), key.slice(-4), now, p.id, API.keys))) fail(409, `You can have up to ${API.keys} keys. Cancel one first.`);
    }
    return {...(await describe(p)), key};
  }
  if (what === "checkout" && method === "POST") {
    const p = await placeFor(pid, true), plan = Object.hasOwn(PLANS, String(body.plan)) && PLANS[body.plan];
    if (!selling(env) || !plan) fail(409, "CrowdHawk Pro isn't on sale yet.");
    if (await one(db, "SELECT 1 AS x FROM subs WHERE place_id = ? AND status = 'active' AND ends > ?", p.id, now)) fail(409, "You already have CrowdHawk Pro.");
    return {priceId: plan.price, customData: {app: "crowdhawk", place: p.id}};
  }
  fail(404, "Not found.");
}

// ---------- payments ----------
// Pro lasts until the end of the period paid for, plus two days in case a renewal is slow.
export async function handlePaddle(env, ev, now) {
  const db = env.DB, d = ev.data || {}, at = Date.parse(ev.occurred_at) || now, type = String(ev.event_type || "");
  const mark = async (sub, set, ...a) => { await run(db, `UPDATE subs SET ${set} WHERE id = ?`, ...a, sub.id); await run(db, "UPDATE places SET pro_until = (SELECT COALESCE(MAX(ends), 0) FROM subs WHERE place_id = ?1) WHERE id = ?1", sub.place_id); };
  if (type === "transaction.completed") {
    const plan = Object.values(PLANS).find(p => (d.items || []).some(i => p.price && i.price?.id === p.price));
    if (!plan) return "not ours";
    const id = d.subscription_id || d.id, had = await one(db, "SELECT * FROM subs WHERE id = ?", id);
    const place = had?.place_id || clip(d.custom_data?.place, 24);
    if (!(await one(db, "SELECT 1 AS x FROM places WHERE id = ?", place))) {
      await run(db, "INSERT INTO alerts (id, at, detail) VALUES (?,?,?)", newId(), now, `Paid, but the place is gone. Cancel and refund it in Paddle: ${clip(d.id, 60)}`);
      return "no place";
    }
    if (had && had.status === "refunded" && at <= had.at) return "refunded already";
    const ends = (Date.parse(d.billing_period?.ends_at) || at + plan.days * DAY) + GRACE;
    await run(db, "INSERT OR IGNORE INTO subs (id, place_id, status, ends, at) VALUES (?,?,'active',?,?)", id, place, ends, at);
    await mark({id, place_id: place}, "ends = MAX(ends, ?), status = CASE WHEN status = 'refunded' THEN 'active' ELSE status END", ends);
    return "pro";
  }
  const sub = await one(db, "SELECT * FROM subs WHERE id = ?", String((type.startsWith("subscription.") ? d.id : d.subscription_id || d.transaction_id) || ""));
  if (!sub) return "nothing to do";
  if (type === "subscription.canceled") { await mark(sub, "status = 'ending', ends = MIN(ends, ?)", Date.parse(d.canceled_at) || at); return "ended"; }
  if (type === "subscription.updated" && at >= sub.at && sub.status !== "refunded") { await mark(sub, "status = ?, at = ?", d.scheduled_change?.action === "cancel" ? "ending" : "active", at); return "updated"; }
  if (/^adjustment\.(created|updated)$/.test(type) && ["refund", "chargeback"].includes(d.action) && d.status === "approved" && d.type !== "partial") { await mark(sub, "status = 'refunded', ends = MIN(ends, ?), at = ?", at, at); return "refunded"; }
  return "nothing to do";
}

// Every day: old counts, the record of changes after 400 days, and pictures no map uses any more. Places are never deleted
// for being quiet, because people may still scan their QR codes.
export async function purge(db, now = Date.now()) {
  await run(db, "DELETE FROM hits WHERE ends <= ?", now);
  await run(db, "DELETE FROM log WHERE at < ?", now - 400 * DAY);
  await run(db, "DELETE FROM reports WHERE last < ?", now - 30 * DAY);
  // Employees who only opened a private map: their email goes 60 days after they last signed in.
  await run(db, "DELETE FROM users WHERE last_seen < ? AND NOT EXISTS (SELECT 1 FROM places WHERE owner = users.id) AND NOT EXISTS (SELECT 1 FROM staff WHERE email = users.email)", now - 60 * DAY);
  await run(db, "DELETE FROM images WHERE at < ? AND NOT EXISTS (SELECT 1 FROM places p WHERE p.id = images.place_id AND (instr(p.draft, images.id) OR instr(COALESCE(p.live, ''), images.id)))", now - 30 * DAY);
}

const HEAD = {"X-Content-Type-Options": "nosniff", "Referrer-Policy": "no-referrer"};
const respond = (data, status, cors) => new Response(JSON.stringify(data), {status, headers: {"Content-Type": "application/json", "Cache-Control": "no-store", ...HEAD, ...(cors ? {"Access-Control-Allow-Origin": cors, "Vary": "Origin"} : {})}});

export default {
  async fetch(req, env, ctx, deps = {}) {
    const origin = req.headers.get("Origin") || "", allowed = env.ALLOWED_ORIGIN || "https://chetan864.github.io", cors = origin === allowed ? allowed : "";
    const path = new URL(req.url).pathname, now = deps.now ? deps.now() : Date.now();
    if (req.method === "OPTIONS") return new Response(null, {status: cors ? 204 : 403, headers: cors ? {"Access-Control-Allow-Origin": cors, "Access-Control-Allow-Methods": "GET, POST, PUT, PATCH, DELETE",
      "Access-Control-Allow-Headers": "Content-Type, Authorization", "Access-Control-Max-Age": "86400", "Vary": "Origin"} : {}});
    if (!env.DB) return respond({error: "The server isn't set up yet."}, 503, cors);
    const max = path === "/paddle/webhook" ? 262144 : /\/images$/.test(path) ? IMAGE_MAX + 200 : /\/draft$/.test(path) ? 300000 : /\/members$/.test(path) ? 65536 : 8192;
    if (Number(req.headers.get("Content-Length") || 0) > max) return respond({error: "Too big."}, 413, cors);
    try {
      if (path === "/paddle/webhook" && req.method === "POST") {
        if (!env.PADDLE_WEBHOOK_SECRET) return respond({error: "Not set up."}, 503, "");
        const raw = await req.text();
        if (!(await verifyPaddle(raw, req.headers.get("Paddle-Signature"), env.PADDLE_WEBHOOK_SECRET, now))) return respond({error: "Bad signature."}, 401, "");
        return respond({ok: true, result: await handlePaddle(env, JSON.parse(raw), now)}, 200, "");
      }
      const img = req.method === "GET" && path.match(/^\/img\/([a-f0-9]{24})$/);              // a floor picture never changes, so it is kept for a year
      if (img) {
        const r = await one(env.DB, "SELECT kind, data FROM images WHERE id = ?", img[1]);
        if (!r) return respond({error: "Not found."}, 404, cors);
        return new Response(Uint8Array.from(atob(r.data), c => c.charCodeAt(0)), {headers: {"Content-Type": "image/" + r.kind, "Cache-Control": "public, max-age=31536000, immutable", "Content-Security-Policy": "default-src 'none'; sandbox", "Access-Control-Allow-Origin": allowed, "Cross-Origin-Resource-Policy": "cross-origin", ...HEAD}});
      }
      if (!cors && origin) return respond({error: "CrowdHawk only."}, 403, "");
      return respond(await route(req, env, deps), 200, cors);
    } catch (e) {
      if (e instanceof HttpError) return respond({error: e.message, ...e.more}, e.status, cors);
      return respond({error: "Something went wrong. Try again."}, 500, cors);
    }
  },
  async scheduled(event, env, ctx) { ctx.waitUntil(purge(env.DB, Date.now())); },
};
