// CrowdHawk server, bundled into one file to paste into the Cloudflare dashboard. Built from server/worker.js.

// route.js
var TYPES = { exit: "Exit", entry: "Entrance", stairs: "Stairs", lift: "Lift", refuge: "Safe waiting place", spot: "QR code spot", path: "Corridor" };
var LIMIT = { points: 600, paths: 1500, floors: 12 };
var STAIR_COST = 15;
var text = (s, n) => (typeof s === "string" ? s : "").replace(/[\u0000-\u001F\u007F\u200B-\u200F\u202A-\u202E\u2066-\u2069]/g, " ").replace(/\s+/g, " ").trim().slice(0, n);
var idOk = (s) => typeof s === "string" && /^[a-z0-9]{4,12}$/.test(s);
var nameOf = (p) => p.n || TYPES[p.t];
function cleanMap(m) {
  if (!m || !Array.isArray(m.floors) || !Array.isArray(m.points) || !Array.isArray(m.paths)) return null;
  if (m.floors.length > LIMIT.floors || m.points.length > LIMIT.points || m.paths.length > LIMIT.paths) return null;
  const floors = [], points = [], paths = [], F = /* @__PURE__ */ new Map(), P = /* @__PURE__ */ new Map(), seen = /* @__PURE__ */ new Set(), num = (v, lo, hi) => Number.isFinite(v) ? Math.min(hi, Math.max(lo, v)) : lo;
  for (const f of m.floors) {
    if (!f || !idOk(f.id) || F.has(f.id)) return null;
    const c = { id: f.id, name: text(f.name, 30) || "Floor", h: +num(f.h, 0.2, 5).toFixed(4), m: Math.round(num(f.m, 5, 2e3)), img: /^[a-f0-9]{24}$/.test(f.img) ? f.img : "" };
    F.set(c.id, c);
    floors.push(c);
  }
  for (const p of m.points) {
    if (!p || !idOk(p.id) || P.has(p.id) || !F.has(p.f) || !Object.hasOwn(TYPES, p.t)) return null;
    const c = { id: p.id, f: p.f, x: +num(p.x, 0, 1).toFixed(4), y: +num(p.y, 0, F.get(p.f).h).toFixed(4), t: p.t, n: text(p.n, 40) };
    if (p.s && isDoor(p)) c.s = 1;
    if (isDoor(p) && Array.isArray(p.g) && p.g.length === 2 && Math.abs(p.g[0]) <= 90 && Math.abs(p.g[1]) <= 180 && p.g.every(Number.isFinite)) c.g = p.g.map((v) => +v.toFixed(6));
    P.set(c.id, c);
    points.push(c);
  }
  for (const e of m.paths) {
    if (!Array.isArray(e) || !P.has(e[0]) || !P.has(e[1]) || e[0] === e[1] || P.get(e[0]).f !== P.get(e[1]).f) continue;
    const k = [e[0], e[1]].sort().join();
    if (!seen.has(k)) {
      seen.add(k);
      paths.push([e[0], e[1]]);
    }
  }
  return { floors, points, paths };
}
function stairLinks(map) {
  const at = new Map(map.floors.map((f, i) => [f.id, i])), by = /* @__PURE__ */ new Map(), out = [];
  for (const p of map.points) if (p.t === "stairs" && p.n) {
    const k = p.n.toLowerCase();
    by.set(k, [...by.get(k) || [], p]);
  }
  for (const list of by.values()) {
    list.sort((a, b) => at.get(a.f) - at.get(b.f));
    for (let i = 1; i < list.length; i++) if (list[i].f !== list[i - 1].f) out.push([list[i - 1].id, list[i].id, at.get(list[i].f) - at.get(list[i - 1].f)]);
  }
  return out;
}
function graph(map) {
  const P = new Map(map.points.map((p) => [p.id, p])), F = new Map(map.floors.map((f, i) => [f.id, { ...f, i }])), near = new Map(map.points.map((p) => [p.id, []]));
  const join = (a, b, d, stairs) => {
    near.get(a).push({ to: b, d, stairs });
    near.get(b).push({ to: a, d, stairs });
  };
  for (const [a, b] of map.paths) {
    const p = P.get(a), q = P.get(b);
    if (p && q) join(a, b, Math.hypot(p.x - q.x, p.y - q.y) * F.get(p.f).m, false);
  }
  for (const [a, b, n] of stairLinks(map)) join(a, b, STAIR_COST * n, true);
  return { map, P, F, near };
}
var isDoor = (p) => p.t === "exit" || p.t === "entry";
function wayOut(g, closed, start, { stepFree = false } = {}) {
  const shut = closed instanceof Set ? closed : new Set(closed || []);
  if (!g.P.has(start)) return null;
  const search = (goal, dir) => {
    const dist = /* @__PURE__ */ new Map([[start, 0]]), from = /* @__PURE__ */ new Map(), done = /* @__PURE__ */ new Set();
    for (; ; ) {
      let u = null, best = Infinity;
      for (const [k, d] of dist) if (!done.has(k) && d < best) {
        best = d;
        u = k;
      }
      if (u === null) return null;
      done.add(u);
      const p = g.P.get(u);
      if (goal(p) && !shut.has(u)) {
        const ids = [u];
        while (from.has(ids[0])) ids.unshift(from.get(ids[0]));
        return { ids, metres: Math.round(best) };
      }
      for (const e of g.near.get(u)) {
        const q = g.P.get(e.to);
        if (shut.has(e.to) || q.t === "lift" || e.stairs && (stepFree || Math.sign(g.F.get(q.f).i - g.F.get(p.f).i) !== dir)) continue;
        const d = best + e.d;
        if (d < (dist.get(e.to) ?? Infinity)) {
          dist.set(e.to, d);
          from.set(e.to, u);
        }
      }
    }
  };
  const door = (p) => isDoor(p) && !(stepFree && p.s);
  let r = search(door, -1) || (stepFree ? null : search(door, 1)), kind = "exit";
  if (!r && stepFree) {
    r = search((p) => p.t === "refuge", 0);
    kind = "refuge";
  }
  return r && { ...r, kind, end: r.ids[r.ids.length - 1], steps: say(g, r.ids, kind) };
}
function say(g, ids, kind) {
  const out = [], pts = ids.map((i) => g.P.get(i)), last = pts.length - 1;
  for (let i = 1; i <= last; i++) {
    const p = pts[i], was = pts[i - 1];
    if (p.f !== was.f) {
      let j = i;
      while (j < last && pts[j + 1].f !== pts[j].f) j++;
      out.push({ f: was.f, text: `Take ${nameOf(was)} ${g.F.get(pts[j].f).i < g.F.get(was.f).i ? "down" : "up"} to ${g.F.get(pts[j].f).name}`, to: pts[j].f });
      i = j;
      if (i === last) break;
      continue;
    }
    if (i === last) out.push({ f: p.f, text: kind === "refuge" ? `Wait at ${nameOf(p)} and tell staff you're there` : `Leave by ${nameOf(p)}` });
    else if (p.n && p.t !== "path" && p.t !== "spot" && !(p.t === "stairs" && pts[i + 1].f !== p.f) && !isDoor(p) && p.t !== "refuge") out.push({ f: p.f, text: `Go past ${p.n}` });
  }
  if (!last) out.push({ f: pts[0].f, text: kind === "refuge" ? `Wait at ${nameOf(pts[0])} and tell staff you're there` : `Leave by ${nameOf(pts[0])}` });
  return out;
}
function check(map) {
  const g = graph(map), out = [], stop = (t) => out.push({ level: "stop", text: t }), look = (t) => out.push({ level: "look", text: t });
  const spots = map.points.filter((p) => p.t === "spot"), fl = (p) => g.F.get(p.f).name;
  if (!map.floors.length) stop("Add a floor.");
  if (!map.points.some(isDoor)) stop("Mark at least one exit.");
  if (!spots.length) stop("Mark at least one QR code spot, where people will scan.");
  const stairs = /* @__PURE__ */ new Map();
  for (const p of map.points) if (p.t === "stairs") {
    if (!p.n) look(`Some stairs on ${fl(p)} have no name. Give them the same name on every floor, so they join up.`);
    else stairs.set(p.n.toLowerCase(), [...stairs.get(p.n.toLowerCase()) || [], p]);
  }
  for (const list of stairs.values()) if (list.length === 1) look(`${list[0].n} is only on ${fl(list[0])}. Mark it on the next floor too, with the same name.`);
  for (const s of spots) {
    if (!s.n) look(`A QR code spot on ${fl(s)} has no name.`);
    const r = wayOut(g, [], s.id), where = `${s.n || "a QR code spot"} (${fl(s)})`;
    if (!r) {
      stop(`There is no way out from ${where}. Join it to an exit.`);
      continue;
    }
    const weak = r.ids.slice(1).find((id) => !wayOut(g, [id], s.id));
    if (weak) {
      const w = g.P.get(weak);
      look(`From ${where} there is only one way out. If ${w.n || "a corridor point on the way"} is blocked, there's no other.`);
    }
    if (!wayOut(g, [], s.id, { stepFree: true })) look(`From ${where} there is no way for someone who can't use stairs. Mark a safe waiting place.`);
  }
  return out;
}

// server/worker.js
var DAY = 864e5;
var FREE = { floors: 2, spots: 10, staff: 2, pro: false };
var PRO = { floors: 12, spots: 300, staff: 25, pro: true };
var PLANS = { month: { usd: 9.99, inr: 928, price: "pri_01maryndpy7z9eta7bmqsm5j8c", days: 31 }, year: { usd: 99, inr: 9194, price: "pri_01maryq96n8frj7v6cdemrr17p", days: 366 } };
var CLIENT_ID = "515574244705-b6mcjm9l94vfh5kbv5n8vfdqucpcuusj.apps.googleusercontent.com";
var SESSION_DAYS = 30;
var GRACE = 2 * DAY;
var IMAGE_MAX = 9e5;
var IMAGES = 40;
var API = { keys: 3, perMinute: 60, perDay: 5e3 };
var MEMBERS = 500;
var MEMBER_DAYS = 7;
var REPORTS = { blocked: "blocked", locked: "locked", wrong: "not like the map" };
var clip = (s, n) => (typeof s === "string" ? s : "").replace(/[\u0000-\u001F\u007F\u200B-\u200F\u202A-\u202E\u2066-\u2069]/g, " ").replace(/\s+/g, " ").trim().slice(0, n);
var enc = new TextEncoder();
var b64u = (bytes2) => btoa(String.fromCharCode(...bytes2)).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
var unb64u = (s) => Uint8Array.from(atob(s.replace(/-/g, "+").replace(/_/g, "/") + "=".repeat((4 - s.length % 4) % 4)), (c) => c.charCodeAt(0));
var bytes = (n) => crypto.getRandomValues(new Uint8Array(n));
var newId = () => Array.from(bytes(12), (x) => x.toString(16).padStart(2, "0")).join("");
var newCode = () => Array.from(bytes(8), (x) => "23456789abcdefghjkmnpqrstuvwxyz"[x % 31]).join("");
var isEmail = (e) => /^[^\s@,;<>"]{1,64}@[^\s@,;<>"]+\.[^\s@,;<>"]{2,}$/.test(e) && e.length <= 120;
var HttpError = class extends Error {
  constructor(status, msg, more) {
    super(msg);
    this.status = status;
    this.more = more;
  }
};
var fail = (status, msg, more) => {
  throw new HttpError(status, msg, more);
};
var ISSUERS = /* @__PURE__ */ new Set(["accounts.google.com", "https://accounts.google.com"]);
var JWKS_URL = "https://www.googleapis.com/oauth2/v3/certs";
var jwksCache = { at: 0, keys: null };
async function googleKeys(fetchFn, now) {
  if (jwksCache.keys && now - jwksCache.at < 36e5) return jwksCache.keys;
  const r = await fetchFn(JWKS_URL);
  if (!r.ok) throw new Error("could not load Google's keys");
  jwksCache = { at: now, keys: (await r.json()).keys };
  return jwksCache.keys;
}
async function verifyGoogleToken(token, clientId, { fetchFn = fetch, now = Date.now() } = {}) {
  const parts = String(token || "").split(".");
  if (parts.length !== 3) throw new Error("not a token");
  const header = JSON.parse(new TextDecoder().decode(unb64u(parts[0])));
  const claims = JSON.parse(new TextDecoder().decode(unb64u(parts[1])));
  if (header.alg !== "RS256") throw new Error("wrong algorithm");
  const jwk = (await googleKeys(fetchFn, now)).find((k) => k.kid === header.kid);
  if (!jwk) throw new Error("unknown key");
  const key = await crypto.subtle.importKey(
    "jwk",
    { kty: "RSA", n: jwk.n, e: jwk.e, alg: "RS256", ext: true },
    { name: "RSASSA-PKCS1-v1_5", hash: "SHA-256" },
    false,
    ["verify"]
  );
  const ok = await crypto.subtle.verify("RSASSA-PKCS1-v1_5", key, unb64u(parts[2]), enc.encode(parts[0] + "." + parts[1]));
  if (!ok) throw new Error("bad signature");
  if (!ISSUERS.has(claims.iss)) throw new Error("wrong issuer");
  if (claims.aud !== clientId) throw new Error("token is for another app");
  const t = Math.floor(now / 1e3);
  if (!(claims.exp > t) || !(claims.iat <= t + 300)) throw new Error("token expired");
  if (!claims.sub) throw new Error("no account id");
  return { sub: String(claims.sub), email: claims.email_verified === true ? String(claims.email || "").toLowerCase() : "", hd: String(claims.hd || "").toLowerCase().slice(0, 120) };
}
async function hmac(secret, text2) {
  const k = await crypto.subtle.importKey("raw", enc.encode(secret), { name: "HMAC", hash: "SHA-256" }, false, ["sign"]);
  return new Uint8Array(await crypto.subtle.sign("HMAC", k, enc.encode(text2)));
}
async function userIdFor(sub, salt) {
  return "u_" + Array.from((await hmac(salt, "google:" + sub)).slice(0, 16), (x) => x.toString(16).padStart(2, "0")).join("");
}
async function makeSession(payload, secret) {
  const body = b64u(enc.encode(JSON.stringify(payload)));
  return body + "." + b64u(await hmac(secret, body));
}
async function readSession(token, secret, now = Date.now()) {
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
  } catch {
    return null;
  }
}
var secretCache = null;
async function secrets(env) {
  if (env.SESSION_SECRET && env.ID_SALT) return { session: env.SESSION_SECRET, salt: env.ID_SALT };
  if (secretCache) return secretCache;
  const rand = () => {
    const a = new Uint8Array(32);
    crypto.getRandomValues(a);
    return b64u(a);
  };
  for (const k of ["session_secret", "id_salt"]) {
    await env.DB.prepare("INSERT OR IGNORE INTO settings (key, value) VALUES (?, ?)").bind(k, rand()).run();
  }
  const get = async (k) => (await env.DB.prepare("SELECT value FROM settings WHERE key = ?").bind(k).first()).value;
  secretCache = { session: env.SESSION_SECRET || await get("session_secret"), salt: env.ID_SALT || await get("id_salt") };
  return secretCache;
}
async function verifyPaddle(raw, header, secret, now = Date.now()) {
  const parts = String(header || "").split(";").map((p) => p.split("="));
  const ts = (parts.find((p) => p[0] === "ts") || [])[1];
  const sigs = parts.filter((p) => p[0] === "h1").map((p) => p[1] || "");
  if (!ts || !sigs.length || Math.abs(now / 1e3 - Number(ts)) > 300) return false;
  const want = Array.from(await hmac(secret, ts + ":" + raw), (x) => x.toString(16).padStart(2, "0")).join("");
  return sigs.some((sig) => {
    if (sig.length !== want.length) return false;
    let diff = 0;
    for (let i = 0; i < want.length; i++) diff |= want.charCodeAt(i) ^ sig.charCodeAt(i);
    return !diff;
  });
}
var one = (db, sql, ...a) => db.prepare(sql).bind(...a).first();
var all = async (db, sql, ...a) => (await db.prepare(sql).bind(...a).all()).results || [];
var run = async (db, sql, ...a) => (await db.prepare(sql).bind(...a).run()).meta.changes;
var isPro = (p, now) => p.pro_until > now;
var planOf = (p, now) => isPro(p, now) ? PRO : FREE;
var selling = (env) => !!env.PADDLE_WEBHOOK_SECRET && Object.values(PLANS).every((p) => p.price);
async function under(db, k, max, ends) {
  const r = await one(db, "INSERT INTO hits (k, n, ends) VALUES (?,1,?) ON CONFLICT (k) DO UPDATE SET n = n + 1 RETURNING n", k, ends);
  return r.n <= max;
}
var sha = async (text2) => Array.from(new Uint8Array(await crypto.subtle.digest("SHA-256", enc.encode(text2))), (x) => x.toString(16).padStart(2, "0")).join("");
var perMinute = /* @__PURE__ */ new Map();
var asObject = (b) => b && typeof b === "object" && !Array.isArray(b) ? b : {};
var OWNED = ["images", "log", "api_keys", "staff", "members", "reports"];
var KINDS = { jpeg: [255, 216, 255], png: [137, 80, 78, 71], webp: [82, 73, 70, 70] };
async function route(req, env, deps) {
  const url = new URL(req.url), path = url.pathname.replace(/\/+$/, "") || "/", method = req.method, db = env.DB, now = deps.now ? deps.now() : Date.now();
  const body = ["POST", "PATCH", "PUT", "DELETE"].includes(method) ? asObject(await req.json().catch(() => ({}))) : {};
  let m;
  if (path === "/health") return { ok: true };
  if (path === "/plans" && method === "GET") {
    const india = (req.headers.get("CF-IPCountry") || req.cf?.country) === "IN";
    return { on: selling(env), currency: india ? "INR" : "USD", free: FREE, pro: PRO, plans: Object.entries(PLANS).map(([k, p]) => ({ kind: k, usd: p.usd, inr: p.inr, priceId: p.price })) };
  }
  const signedIn = async () => {
    const s = await readSession((req.headers.get("Authorization") || "").replace(/^Bearer\s+/i, ""), (await secrets(env)).session, now);
    return s && one(db, "SELECT * FROM users WHERE id = ?", s.u);
  };
  const mayOpen = async (p) => {
    if (!p.priv) return false;
    const u = await signedIn();
    if (u) {
      if (p.owner === u.id || await one(db, "SELECT 1 AS x FROM staff WHERE place_id = ?1 AND email = ?2 UNION SELECT 1 FROM members WHERE place_id = ?1 AND email = ?2", p.id, u.email)) return false;
      if (p.domain && u.hd === p.domain) {
        if (now - u.last_seen < MEMBER_DAYS * DAY) return false;
        if (!p.alarm) fail(401, "Sign in again to open this map.", { private: true });
      }
    }
    if (p.alarm) return true;
    if (!u) fail(401, "This map is only for people who work here. Sign in to open it.", { private: true });
    fail(403, "This account can't open this map. Use your work account, or ask the person who looks after the building to add you.", { private: true });
  };
  if ((m = path.match(/^\/p\/([a-z0-9]{8})(\/now)?$/)) && method === "GET") {
    const p = await one(db, `SELECT id, owner, priv, domain, name, live_at, approver, closed, alarm, v${m[2] ? "" : ", live"} FROM places WHERE code = ? AND live_at IS NOT NULL`, m[1]);
    if (!p) fail(404, "This map isn't in use. Follow the exit signs and ask staff.");
    const guest = await mayOpen(p), live = { v: p.v, at: now, closed: JSON.parse(p.closed), alarm: !!p.alarm, priv: !!p.priv, guest };
    return m[2] ? { ...live, map: p.live_at } : { ...live, name: p.name, map: JSON.parse(p.live), published: p.live_at, approver: p.approver };
  }
  if ((m = path.match(/^\/p\/([a-z0-9]{8})\/report$/)) && method === "POST") {
    const p = await one(db, "SELECT id, owner, priv, domain, alarm, live, closed FROM places WHERE code = ? AND live_at IS NOT NULL", m[1]);
    if (!p) fail(404, "This map isn't in use. Tell a staff member.");
    await mayOpen(p);
    const kind = String(body.kind), pt = JSON.parse(p.live).points.find((x) => x.id === body.point);
    if (!Object.hasOwn(REPORTS, kind) || !pt || pt.t === "spot" || pt.t === "path" && !pt.n) fail(400, "Choose what is wrong, and where.");
    if (kind !== "wrong" && JSON.parse(p.closed).includes(pt.id)) return { ok: true, closed: true };
    const slot = Math.floor(now / 6e5), ip = req.headers.get("CF-Connecting-IP") || "", who = b64u((await hmac((await secrets(env)).salt, `report:${slot}:${ip}`)).slice(0, 12));
    if (!await under(db, `rep:${p.id}:${who}`, 30, now + 12e5) || !await under(db, `rep:${p.id}:${slot}`, 300, now + 12e5)) fail(429, "Many reports came in just now. Tell a staff member directly.");
    await run(db, "INSERT INTO reports (id, place_id, point, kind, n, first, last) VALUES (?1,?2,?3,?4,1,?5,?5) ON CONFLICT (place_id, point, kind) DO UPDATE SET n = n + 1, last = excluded.last", newId(), p.id, pt.id, kind, now);
    return { ok: true };
  }
  const reportsOf = async (id, live) => {
    const rows = live ? await all(db, "SELECT id, point, kind, n, first, last FROM reports WHERE place_id = ? ORDER BY last DESC, rowid DESC LIMIT 50", id) : [];
    if (!rows.length) return [];
    const on = new Set(JSON.parse(live).points.map((x) => x.id));
    return rows.filter((r) => on.has(r.point));
  };
  const setClosed = async (p, id, on, who) => {
    const pt = p.live && JSON.parse(p.live).points.find((x) => x.id === id);
    if (!pt) fail(404, "That point isn't on the published map.");
    if (pt.t === "spot") fail(400, "A QR code spot can't be closed. Close the exit, the stairs or the corridor.");
    const n = await run(db, on ? "UPDATE places SET closed = json_insert(closed, '$[#]', ?1), v = v + 1 WHERE id = ?2 AND NOT EXISTS (SELECT 1 FROM json_each(closed) WHERE value = ?1)" : "UPDATE places SET closed = (SELECT json_group_array(value) FROM json_each(places.closed) WHERE value <> ?1), v = v + 1 WHERE id = ?2 AND EXISTS (SELECT 1 FROM json_each(closed) WHERE value = ?1)", id, p.id);
    if (on) await run(db, "DELETE FROM reports WHERE place_id = ? AND point = ? AND kind <> 'wrong'", p.id, id);
    if (n) await note(p.id, who, `${on ? "Closed" : "Opened"} ${nameOf(pt)} (${JSON.parse(p.live).floors.find((f) => f.id === pt.f).name})`);
  };
  const setAlarm = async (p, on, who) => {
    if (!p.live) fail(409, "Publish the map first.");
    if (await run(db, "UPDATE places SET alarm = ?, v = v + 1 WHERE id = ? AND alarm <> ?", on ? 1 : 0, p.id, on ? 1 : 0)) await note(p.id, who, on ? "Told visitors to leave now" : "Ended “Leave now”");
  };
  const note = (id, who, what2) => run(db, "INSERT INTO log (id, place_id, at, who, what) VALUES (?,?,?,?,?)", newId(), id, now, clip(who, 120), clip(what2, 160));
  if (path.startsWith("/v1/")) {
    if (req.headers.get("Origin")) fail(403, "Call the API from your server, not from a web page. A key in a web page can be copied by anyone.");
    const key = (req.headers.get("Authorization") || "").replace(/^Bearer\s+/i, "");
    const k = /^chk_[A-Za-z0-9_-]{43}$/.test(key) && await one(db, "SELECT k.id AS key_id, k.name AS key_name, k.last_used, p.* FROM api_keys k JOIN places p ON p.id = k.place_id WHERE k.hash = ?", await sha(key));
    if (!k) fail(401, "This API key isn't right, or it was cancelled.");
    if (!isPro(k, now)) fail(403, "The API is part of CrowdHawk Pro.");
    const slot = Math.floor(now / 6e4), had = perMinute.get(k.id), count = had?.slot === slot ? had.n + 1 : 1;
    if (perMinute.size > 5e3) perMinute.clear();
    perMinute.set(k.id, { slot, n: count });
    const p = path.slice(3), acts = p.match(/^\/points\/([a-z0-9]{4,12})\/(close|open)$/), closing = acts && acts[2] === "close" || p === "/leave-now" && body.on === true;
    if (!closing) {
      if (count > API.perMinute) fail(429, `Up to ${API.perMinute} calls a minute. Wait a minute, then try again.`);
      if (!await under(db, `api:${k.id}:${new Date(now).toISOString().slice(0, 10)}`, API.perDay, now + 2 * DAY)) fail(429, `Up to ${API.perDay} calls a day. The count starts again at midnight UTC.`);
    } else if (count > 600) fail(429, "Too many calls. Wait a minute.");
    if (now - (k.last_used || 0) > 36e5) await run(db, "UPDATE api_keys SET last_used = ? WHERE id = ?", now, k.key_id);
    const who = "API: " + k.key_name, state = async () => {
      const r = await one(db, "SELECT name, live, closed, alarm FROM places WHERE id = ?", k.id), map = r.live && JSON.parse(r.live), shut = new Set(JSON.parse(r.closed));
      return {
        place: r.name,
        leave_now: !!r.alarm,
        points: map ? map.points.filter((x) => !["spot", "path"].includes(x.t) || shut.has(x.id)).map((x) => ({ id: x.id, type: x.t, name: nameOf(x), floor: map.floors.find((f) => f.id === x.f).name, closed: shut.has(x.id) })) : [],
        reports: (await reportsOf(k.id, r.live)).map((x) => ({ point: x.point, name: nameOf(map.points.find((y) => y.id === x.point)), problem: x.kind, times: x.n, first: x.first, last: x.last }))
      };
    };
    if (p === "/place" && method === "GET") return state();
    if (acts && method === "POST") {
      await setClosed(k, acts[1], acts[2] === "close", who);
      return state();
    }
    if (p === "/leave-now" && method === "POST") {
      if (typeof body.on !== "boolean") fail(400, "Send on as true or false.");
      await setAlarm(k, body.on, who);
      return state();
    }
    fail(404, "There is no such address in the API.");
  }
  const sec = await secrets(env);
  if (path === "/auth/google" && method === "POST") {
    let c;
    try {
      c = await (deps.verify || verifyGoogleToken)(body.credential, env.GOOGLE_CLIENT_ID || CLIENT_ID, { now });
    } catch {
      fail(401, "Google sign-in didn't work. Try again.");
    }
    if (!c.email) fail(401, "This Google account has no confirmed email address.");
    const u = await userIdFor(c.sub, sec.salt);
    await run(db, "INSERT INTO users (id, email, created, last_seen, hd) VALUES (?,?,?,?,?) ON CONFLICT (id) DO UPDATE SET email = excluded.email, last_seen = excluded.last_seen, hd = excluded.hd", u, c.email, now, now, c.hd || "");
    return { token: await makeSession({ u, exp: now + SESSION_DAYS * DAY }, sec.session) };
  }
  const me = await signedIn();
  if (!me) fail(401, "Sign in with Google first.");
  const admin = String(env.ADMIN_EMAILS || "chetan.vs9202@gmail.com").toLowerCase().split(",").map((s) => s.trim()).includes(me.email);
  const placeFor = async (id, ownerOnly) => {
    const p = await one(db, "SELECT * FROM places WHERE id = ?", id);
    if (p && p.owner === me.id) return p;
    if (!p || !await one(db, "SELECT 1 AS x FROM staff WHERE place_id = ? AND email = ?", id, me.email)) fail(403, "You don't have access to this place.");
    if (ownerOnly) fail(403, "Only the owner can change this.");
    return p;
  };
  const again = (id) => one(db, "SELECT * FROM places WHERE id = ?", id);
  const describe = async (p) => {
    const mine = p.owner === me.id;
    return {
      id: p.id,
      code: p.code,
      name: p.name,
      owner: mine,
      pro: isPro(p, now),
      proUntil: isPro(p, now) ? p.pro_until : 0,
      limits: planOf(p, now),
      live: p.live ? JSON.parse(p.live) : null,
      published: p.live_at || 0,
      approver: p.approver,
      closed: JSON.parse(p.closed),
      alarm: !!p.alarm,
      v: p.v,
      priv: !!p.priv,
      domain: mine ? p.domain : void 0,
      reports: await reportsOf(p.id, p.live),
      draft: mine ? JSON.parse(p.draft) : void 0,
      rev: mine ? p.rev : void 0,
      changed: mine ? p.draft !== p.live : void 0,
      log: await all(db, "SELECT at, who, what FROM log WHERE place_id = ? ORDER BY at DESC, rowid DESC LIMIT 30", p.id),
      keys: mine ? await all(db, "SELECT id, name, tail, created, last_used AS used FROM api_keys WHERE place_id = ? ORDER BY created", p.id) : void 0,
      staff: mine ? (await all(db, "SELECT email FROM staff WHERE place_id = ? ORDER BY created, email", p.id)).map((s) => s.email) : void 0
    };
  };
  if (path === "/me" && method === "GET") {
    const rows = await all(db, "SELECT * FROM places WHERE owner = ? OR id IN (SELECT place_id FROM staff WHERE email = ?) ORDER BY owner = ? DESC, name", me.id, me.email, me.id);
    return { email: me.email, places: await Promise.all(rows.map(describe)), selling: selling(env), alerts: admin ? await all(db, "SELECT id, at, detail FROM alerts ORDER BY at DESC LIMIT 20") : void 0 };
  }
  if (path === "/me" && method === "DELETE") {
    const p = await one(db, "SELECT * FROM places WHERE owner = ?", me.id);
    if (p) {
      if (await one(db, "SELECT 1 AS x FROM subs WHERE place_id = ? AND status = 'active' AND ends > ?", p.id, now)) fail(409, "Cancel CrowdHawk Pro first, from the link in Paddle's email. Then you can delete this, so you aren't charged again.");
      for (const t of OWNED) await run(db, `DELETE FROM ${t} WHERE place_id = ?`, p.id);
      await run(db, "DELETE FROM places WHERE id = ?", p.id);
    }
    await run(db, "DELETE FROM staff WHERE email = ?", me.email);
    await run(db, "DELETE FROM members WHERE email = ?", me.email);
    await run(db, "DELETE FROM users WHERE id = ?", me.id);
    return { ok: true };
  }
  if ((m = path.match(/^\/alerts\/([a-f0-9]{24})$/)) && method === "DELETE") {
    if (!admin) fail(403, "Owner only.");
    await run(db, "DELETE FROM alerts WHERE id = ?", m[1]);
    return { ok: true };
  }
  if (path === "/places" && method === "POST") {
    const name = clip(body.name, 60);
    if (!name) fail(400, "Type the name of your place.");
    const id = newId(), n = await run(db, "INSERT INTO places (id, code, owner, name, created, draft) SELECT ?,?,?,?,?,? WHERE NOT EXISTS (SELECT 1 FROM places WHERE owner = ?)", id, newCode(), me.id, name, now, JSON.stringify({ floors: [], points: [], paths: [] }), me.id);
    if (!n) fail(409, "You already have a place. Rename it in Settings.");
    return describe(await again(id));
  }
  if (!(m = path.match(/^\/places\/([a-f0-9]{24})(?:\/([a-z-]+)(?:\/([a-z0-9]{4,24}))?)?$/))) fail(404, "Not found.");
  const [, pid, what, arg] = m;
  if (!what && method === "GET") return describe(await placeFor(pid));
  if (!what && method === "PATCH") {
    const p = await placeFor(pid, true), name = clip(body.name, 60);
    if (!name) fail(400, "Type the name of your place.");
    await run(db, "UPDATE places SET name = ?, v = v + 1 WHERE id = ?", name, p.id);
    return describe(await again(p.id));
  }
  if (what === "images" && method === "POST") {
    const p = await placeFor(pid, true), d = String(body.data || "").match(/^data:image\/(jpeg|png|webp);base64,([A-Za-z0-9+/]+=*)$/);
    if (!d) fail(400, "Use a JPG, PNG or WebP picture.");
    if (d[2].length > IMAGE_MAX) fail(413, "This picture is too big.");
    if (!KINDS[d[1]].every((b, i) => atob(d[2].slice(0, 8)).charCodeAt(i) === b)) fail(400, "This file isn't a picture.");
    if (!await under(db, `img:${p.id}:${new Date(now).toISOString().slice(0, 10)}`, 60, now + 2 * DAY)) fail(429, "That's a lot of pictures for one day. Try again tomorrow.");
    const used = (p.draft + (p.live || "")).match(/[a-f0-9]{24}/g) || [];
    if ((await one(db, "SELECT COUNT(*) AS n FROM images WHERE place_id = ?", p.id)).n >= IMAGES) await run(db, `DELETE FROM images WHERE place_id = ? AND at < ? AND id NOT IN (SELECT value FROM json_each(?))`, p.id, now - 36e5, JSON.stringify(used));
    const id = newId();
    await run(db, "INSERT INTO images (id, place_id, kind, data, at) VALUES (?,?,?,?,?)", id, p.id, d[1], d[2], now);
    return { id };
  }
  if (what === "draft" && method === "PUT") {
    const p = await placeFor(pid, true), map = cleanMap(body.map), lim = planOf(p, now);
    if (!map) fail(400, "This map couldn't be saved. Reload the page and try again.");
    const more = isPro(p, now) ? "" : ` CrowdHawk Pro allows ${PRO.floors} floors and ${PRO.spots} QR code spots.`;
    if (map.floors.length > lim.floors) fail(409, `You can have up to ${lim.floors} floors.` + more);
    if (map.points.filter((x) => x.t === "spot").length > lim.spots) fail(409, `You can have up to ${lim.spots} QR code spots.` + more);
    const mine = new Set((await all(db, "SELECT id FROM images WHERE place_id = ?", p.id)).map((x) => x.id));
    for (const f of map.floors) if (f.img && !mine.has(f.img)) f.img = "";
    if (!await run(db, "UPDATE places SET draft = ?, rev = rev + 1 WHERE id = ? AND rev = ?", JSON.stringify(map), p.id, Number(body.rev))) fail(409, "This map was changed in another window. Reload to get the latest.");
    return { rev: p.rev + 1, changed: JSON.stringify(map) !== p.live, problems: check(map) };
  }
  if (what === "publish" && method === "POST") {
    const p = await placeFor(pid, true), map = JSON.parse(p.draft), approver = clip(body.approver, 80);
    if (Number(body.rev) !== p.rev) fail(409, "This map was changed in another window. Reload to get the latest.");
    if (approver.length < 3 || body.checked !== true) fail(400, "Type the name of the fire safety officer or responsible person who checked this map, and tick the box.");
    const bad = check(map).find((x) => x.level === "stop");
    if (bad) fail(409, bad.text);
    const lim = planOf(p, now);
    if (map.floors.length > lim.floors || map.points.filter((x) => x.t === "spot").length > lim.spots) fail(409, "This map is bigger than the free plan allows. The map visitors see now stays as it is.");
    await run(db, "UPDATE places SET live = draft, live_at = ?2, approver = ?3, v = v + 1, closed = (SELECT json_group_array(value) FROM json_each(places.closed) WHERE value IN (SELECT value FROM json_each(?4))) WHERE id = ?1 AND rev = ?5", p.id, now, approver, JSON.stringify(map.points.map((x) => x.id)), p.rev);
    await run(db, "DELETE FROM reports WHERE place_id = ? AND point NOT IN (SELECT value FROM json_each(?))", p.id, JSON.stringify(map.points.map((x) => x.id)));
    await note(p.id, me.email, `Published the map, checked by ${approver}`);
    return describe(await again(p.id));
  }
  if (what === "points" && method === "POST") {
    const p = await placeFor(pid);
    await setClosed(p, arg, body.closed === true, me.email);
    return describe(await again(p.id));
  }
  if (what === "alarm" && method === "POST") {
    const p = await placeFor(pid);
    await setAlarm(p, body.on === true, me.email);
    return describe(await again(p.id));
  }
  if (what === "reports" && method === "DELETE") {
    const p = await placeFor(pid), r = await one(db, "DELETE FROM reports WHERE id = ? AND place_id = ? RETURNING point, kind", arg || "", p.id), pt = r && p.live && JSON.parse(p.live).points.find((x) => x.id === r.point);
    if (pt) await note(p.id, me.email, `Checked a report: ${nameOf(pt)} (${REPORTS[r.kind]})`);
    return describe(await again(p.id));
  }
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
    const p = await placeFor(pid, true);
    let bad = [];
    if (method === "DELETE") await run(db, "DELETE FROM members WHERE place_id = ? AND email = ?", p.id, clip(body.email, 120).toLowerCase());
    if (method === "POST") {
      if (!isPro(p, now)) fail(409, "Private maps are part of CrowdHawk Pro.");
      const list = [...new Set(String(body.emails || "").toLowerCase().split(/[\s,;]+/).filter(Boolean))], good = list.filter(isEmail);
      bad = list.filter((e) => !isEmail(e)).slice(0, 5).map((e) => clip(e, 60));
      if (!good.length) fail(400, "Check the email addresses.");
      const had = (await one(db, "SELECT COUNT(*) AS n FROM members WHERE place_id = ?1 AND email NOT IN (SELECT value FROM json_each(?2))", p.id, JSON.stringify(good))).n;
      if (had + good.length > MEMBERS) fail(409, `You can add up to ${MEMBERS} people one by one. For more, use your company's domain.`);
      await run(db, "INSERT OR IGNORE INTO members (place_id, email, created) SELECT ?1, value, ?2 FROM json_each(?3)", p.id, now, JSON.stringify(good));
    }
    return { members: (await all(db, "SELECT email FROM members WHERE place_id = ? ORDER BY email", p.id)).map((x) => x.email), max: MEMBERS, bad };
  }
  if (what === "staff" && (method === "POST" || method === "DELETE")) {
    const p = await placeFor(pid, true), email = clip(body.email, 120).toLowerCase(), max = planOf(p, now).staff;
    if (!isEmail(email)) fail(400, "Check the email address.");
    if (method === "DELETE") await run(db, "DELETE FROM staff WHERE place_id = ? AND email = ?", p.id, email);
    else {
      if (email === me.email) fail(400, "That's you. You already have access.");
      const n = await run(db, "INSERT OR IGNORE INTO staff (place_id, email, created) SELECT ?,?,? WHERE (SELECT COUNT(*) FROM staff WHERE place_id = ?) < ?", p.id, email, now, p.id, max - 1);
      if (!n && !await one(db, "SELECT 1 AS x FROM staff WHERE place_id = ? AND email = ?", p.id, email)) fail(409, isPro(p, now) ? `You can have up to ${max} people, with you.` : `The free plan is for ${FREE.staff} people, with you. CrowdHawk Pro is for ${PRO.staff}.`);
    }
    return describe(p);
  }
  if (what === "keys" && method === (arg ? "DELETE" : "POST")) {
    const p = await placeFor(pid, true);
    let key;
    if (arg) await run(db, "DELETE FROM api_keys WHERE id = ? AND place_id = ?", arg, p.id);
    else {
      if (!isPro(p, now)) fail(409, "The API is part of CrowdHawk Pro.");
      key = "chk_" + b64u(bytes(32));
      if (!await run(db, "INSERT INTO api_keys (id, place_id, name, hash, tail, created) SELECT ?,?,?,?,?,? WHERE (SELECT COUNT(*) FROM api_keys WHERE place_id = ?) < ?", newId(), p.id, clip(body.name, 40) || "My system", await sha(key), key.slice(-4), now, p.id, API.keys)) fail(409, `You can have up to ${API.keys} keys. Cancel one first.`);
    }
    return { ...await describe(p), key };
  }
  if (what === "checkout" && method === "POST") {
    const p = await placeFor(pid, true), plan = Object.hasOwn(PLANS, String(body.plan)) && PLANS[body.plan];
    if (!selling(env) || !plan) fail(409, "CrowdHawk Pro isn't on sale yet.");
    if (await one(db, "SELECT 1 AS x FROM subs WHERE place_id = ? AND status = 'active' AND ends > ?", p.id, now)) fail(409, "You already have CrowdHawk Pro.");
    return { priceId: plan.price, customData: { app: "crowdhawk", place: p.id } };
  }
  fail(404, "Not found.");
}
async function handlePaddle(env, ev, now) {
  const db = env.DB, d = ev.data || {}, at = Date.parse(ev.occurred_at) || now, type = String(ev.event_type || "");
  const mark = async (sub2, set, ...a) => {
    await run(db, `UPDATE subs SET ${set} WHERE id = ?`, ...a, sub2.id);
    await run(db, "UPDATE places SET pro_until = (SELECT COALESCE(MAX(ends), 0) FROM subs WHERE place_id = ?1) WHERE id = ?1", sub2.place_id);
  };
  if (type === "transaction.completed") {
    const plan = Object.values(PLANS).find((p) => (d.items || []).some((i) => p.price && i.price?.id === p.price));
    if (!plan) return "not ours";
    const id = d.subscription_id || d.id, had = await one(db, "SELECT * FROM subs WHERE id = ?", id);
    const place = had?.place_id || clip(d.custom_data?.place, 24);
    if (!await one(db, "SELECT 1 AS x FROM places WHERE id = ?", place)) {
      await run(db, "INSERT INTO alerts (id, at, detail) VALUES (?,?,?)", newId(), now, `Paid, but the place is gone. Cancel and refund it in Paddle: ${clip(d.id, 60)}`);
      return "no place";
    }
    if (had && had.status === "refunded" && at <= had.at) return "refunded already";
    const ends = (Date.parse(d.billing_period?.ends_at) || at + plan.days * DAY) + GRACE;
    await run(db, "INSERT OR IGNORE INTO subs (id, place_id, status, ends, at) VALUES (?,?,'active',?,?)", id, place, ends, at);
    await mark({ id, place_id: place }, "ends = MAX(ends, ?), status = CASE WHEN status = 'refunded' THEN 'active' ELSE status END", ends);
    return "pro";
  }
  const sub = await one(db, "SELECT * FROM subs WHERE id = ?", String((type.startsWith("subscription.") ? d.id : d.subscription_id || d.transaction_id) || ""));
  if (!sub) return "nothing to do";
  if (type === "subscription.canceled") {
    await mark(sub, "status = 'ending', ends = MIN(ends, ?)", Date.parse(d.canceled_at) || at);
    return "ended";
  }
  if (type === "subscription.updated" && at >= sub.at && sub.status !== "refunded") {
    await mark(sub, "status = ?, at = ?", d.scheduled_change?.action === "cancel" ? "ending" : "active", at);
    return "updated";
  }
  if (/^adjustment\.(created|updated)$/.test(type) && ["refund", "chargeback"].includes(d.action) && d.status === "approved" && d.type !== "partial") {
    await mark(sub, "status = 'refunded', ends = MIN(ends, ?), at = ?", at, at);
    return "refunded";
  }
  return "nothing to do";
}
async function purge(db, now = Date.now()) {
  await run(db, "DELETE FROM hits WHERE ends <= ?", now);
  await run(db, "DELETE FROM log WHERE at < ?", now - 400 * DAY);
  await run(db, "DELETE FROM reports WHERE last < ?", now - 30 * DAY);
  await run(db, "DELETE FROM users WHERE last_seen < ? AND NOT EXISTS (SELECT 1 FROM places WHERE owner = users.id) AND NOT EXISTS (SELECT 1 FROM staff WHERE email = users.email)", now - 60 * DAY);
  await run(db, "DELETE FROM images WHERE at < ? AND NOT EXISTS (SELECT 1 FROM places p WHERE p.id = images.place_id AND (instr(p.draft, images.id) OR instr(COALESCE(p.live, ''), images.id)))", now - 30 * DAY);
}
var HEAD = { "X-Content-Type-Options": "nosniff", "Referrer-Policy": "no-referrer" };
var respond = (data, status, cors) => new Response(JSON.stringify(data), { status, headers: { "Content-Type": "application/json", "Cache-Control": "no-store", ...HEAD, ...cors ? { "Access-Control-Allow-Origin": cors, "Vary": "Origin" } : {} } });
var worker_default = {
  async fetch(req, env, ctx, deps = {}) {
    const origin = req.headers.get("Origin") || "", allowed = env.ALLOWED_ORIGIN || "https://chetan864.github.io", cors = origin === allowed ? allowed : "";
    const path = new URL(req.url).pathname, now = deps.now ? deps.now() : Date.now();
    if (req.method === "OPTIONS") return new Response(null, { status: cors ? 204 : 403, headers: cors ? {
      "Access-Control-Allow-Origin": cors,
      "Access-Control-Allow-Methods": "GET, POST, PUT, PATCH, DELETE",
      "Access-Control-Allow-Headers": "Content-Type, Authorization",
      "Access-Control-Max-Age": "86400",
      "Vary": "Origin"
    } : {} });
    if (!env.DB) return respond({ error: "The server isn't set up yet." }, 503, cors);
    const max = path === "/paddle/webhook" ? 262144 : /\/images$/.test(path) ? IMAGE_MAX + 200 : /\/draft$/.test(path) ? 3e5 : /\/members$/.test(path) ? 65536 : 8192;
    if (Number(req.headers.get("Content-Length") || 0) > max) return respond({ error: "Too big." }, 413, cors);
    try {
      if (path === "/paddle/webhook" && req.method === "POST") {
        if (!env.PADDLE_WEBHOOK_SECRET) return respond({ error: "Not set up." }, 503, "");
        const raw = await req.text();
        if (!await verifyPaddle(raw, req.headers.get("Paddle-Signature"), env.PADDLE_WEBHOOK_SECRET, now)) return respond({ error: "Bad signature." }, 401, "");
        return respond({ ok: true, result: await handlePaddle(env, JSON.parse(raw), now) }, 200, "");
      }
      const img = req.method === "GET" && path.match(/^\/img\/([a-f0-9]{24})$/);
      if (img) {
        const r = await one(env.DB, "SELECT kind, data FROM images WHERE id = ?", img[1]);
        if (!r) return respond({ error: "Not found." }, 404, cors);
        return new Response(Uint8Array.from(atob(r.data), (c) => c.charCodeAt(0)), { headers: { "Content-Type": "image/" + r.kind, "Cache-Control": "public, max-age=31536000, immutable", "Content-Security-Policy": "default-src 'none'; sandbox", "Access-Control-Allow-Origin": allowed, "Cross-Origin-Resource-Policy": "cross-origin", ...HEAD } });
      }
      if (!cors && origin) return respond({ error: "CrowdHawk only." }, 403, "");
      return respond(await route(req, env, deps), 200, cors);
    } catch (e) {
      if (e instanceof HttpError) return respond({ error: e.message, ...e.more }, e.status, cors);
      return respond({ error: "Something went wrong. Try again." }, 500, cors);
    }
  },
  async scheduled(event, env, ctx) {
    ctx.waitUntil(purge(env.DB, Date.now()));
  }
};
export {
  worker_default as default
};
