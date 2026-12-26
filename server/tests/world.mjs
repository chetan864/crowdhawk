// A CrowdHawk server on Node's own SQLite, in place of Cloudflare D1.
import {readFileSync} from "node:fs"; import {DatabaseSync} from "node:sqlite"; import {createHmac} from "node:crypto";
import server, {PLANS} from "../worker.js";
export const PAY = {PADDLE_WEBHOOK_SECRET: "k"};
const clean = h => Object.fromEntries(Object.entries(h).filter(([, v]) => v !== ""));
// Two floors. Shop is upstairs between Stairs A and Stairs B; downstairs each staircase leads to its own gate. The lift is a trap: it's the shortest.
export const MALL = {floors: [{id: "gfgf", name: "Ground floor", h: 0.6, m: 100}, {id: "ffff", name: "First floor", h: 0.6, m: 100}],
  points: [{id: "gate1", f: "gfgf", x: 0.05, y: 0.3, t: "exit", n: "Gate 1"}, {id: "gate2", f: "gfgf", x: 0.95, y: 0.3, t: "exit", n: "Gate 2", s: 1}, {id: "sa00", f: "gfgf", x: 0.2, y: 0.3, t: "stairs", n: "Stairs A"}, {id: "sb00", f: "gfgf", x: 0.8, y: 0.3, t: "stairs", n: "Stairs B"},
    {id: "info", f: "gfgf", x: 0.48, y: 0.3, t: "spot", n: "Help desk"}, {id: "li00", f: "gfgf", x: 0.5, y: 0.2, t: "lift", n: "Lift"}, {id: "sa11", f: "ffff", x: 0.2, y: 0.3, t: "stairs", n: "stairs a"}, {id: "sb11", f: "ffff", x: 0.8, y: 0.3, t: "stairs", n: "Stairs B"},
    {id: "shop", f: "ffff", x: 0.45, y: 0.3, t: "spot", n: "Food court"}, {id: "li11", f: "ffff", x: 0.5, y: 0.2, t: "lift", n: "Lift"}, {id: "safe", f: "ffff", x: 0.9, y: 0.5, t: "refuge", n: "Room 12"}],
  paths: [["gate1", "sa00"], ["sa00", "info"], ["info", "sb00"], ["sb00", "gate2"], ["info", "li00"], ["sa11", "shop"], ["shop", "sb11"], ["shop", "li11"], ["sb11", "safe"]]};
export const JPG = "data:image/jpeg;base64," + Buffer.from([0xff, 0xd8, 0xff, 0xe0, 1, 2, 3, 4, 5]).toString("base64");
export function world(extra = {}) {
  PLANS.month.price = "pri_m"; PLANS.year.price = "pri_y";
  const raw = new DatabaseSync(":memory:"); raw.exec(readFileSync(new URL("../schema.sql", import.meta.url), "utf8"));
  const net = () => new Promise(r => setTimeout(r, Math.random() * 3));   // D1 answers over a network, so requests overlap
  const DB = {prepare: sql => { const mk = args => ({bind: (...a) => mk(a), first: async () => { await net(); return raw.prepare(sql).get(...args) ?? null; }, all: async () => { await net(); return {results: raw.prepare(sql).all(...args)}; },
    run: async () => { await net(); return {meta: {changes: Number(raw.prepare(sql).run(...args).changes)}}; }}); return mk([]); }};
  const w = {raw, env: {DB, GOOGLE_CLIENT_ID: "x", SESSION_SECRET: "s", ID_SALT: "t", ...extra}, now: Date.UTC(2026, 11, 26, 5)};
  const deps = {now: () => w.now, verify: async c => (c.includes("@") ? {sub: c, email: c, hd: c.endsWith("@tech.example") ? "tech.example" : ""} : {sub: c, email: c + "@example.com"})};
  w.fetch = (path, init) => server.fetch(new Request("https://api.test" + path, init), w.env, {}, deps);
  w.call = async (tok, method, path, body, headers = {}) => { const r = await w.fetch(path, {method, headers: clean({Origin: "https://chetan864.github.io", ...(tok ? {Authorization: "Bearer " + tok} : {}), ...headers}), body: body ? JSON.stringify(body) : undefined}); const d = await r.json().catch(() => ({})); return {...d, pub: d.code, code: r.status}; };
  w.event = async (event_type, data, {secret = "k"} = {}) => { const body = JSON.stringify({event_type, occurred_at: new Date(w.now).toISOString(), data}), ts = Math.floor(w.now / 1000);
    const r = await w.fetch("/paddle/webhook", {method: "POST", body, headers: {"Paddle-Signature": `ts=${ts};h1=${createHmac("sha256", secret).update(ts + ":" + body).digest("hex")}`}}); return {...(await r.json()), code: r.status}; };
  w.staff = async name => (await w.call("", "POST", "/auth/google", {credential: name})).token;
  w.open = async (name = "asha") => { const tok = await w.staff(name), p = await w.call(tok, "POST", "/places", {name: "City Mall"}); return {tok, p}; };
  w.live = async (name, map = MALL) => { const o = await w.open(name), d = await w.call(o.tok, "PUT", `/places/${o.p.id}/draft`, {map, rev: 0}); o.p = await w.call(o.tok, "POST", `/places/${o.p.id}/publish`, {rev: d.rev, approver: "Officer Rao", checked: true}); o.see = () => w.call("", "GET", "/p/" + o.p.pub); return o; };
  w.pro = async () => { const o = await w.live(); w.raw.exec("UPDATE places SET pro_until = 99999999999999"); const k = (await w.call(o.tok, "POST", `/places/${o.p.id}/keys`, {name: "Fire panel"})).key; return {...o, k, api: (m, path, b, key = k) => w.call("", m, "/v1" + path, b, {Origin: "", Authorization: "Bearer " + key})}; };
  return w;
}
// A made-up research block, 100 m by 50 m, in the shape of Apple's IMDF files. Lab block has two floors, and Canteen is another building.
export function imdf() {
  const kx = 1 / (111320 * Math.cos(17.44 * Math.PI / 180)), ky = 1 / 110574, at = (x, y) => [78.38 + x * kx, 17.44 - y * ky], box = (x, y, w, t) => ({type: "Polygon", coordinates: [[at(x, y), at(x + w, y), at(x + w, y + t), at(x, y + t), at(x, y)]]}), C = features => ({type: "FeatureCollection", features});
  const F = (id, feature_type, geometry, properties) => ({id, type: "Feature", feature_type, geometry, properties}), L = (id, ordinal, name, b) => F(id, "level", box(b === "B2" ? 200 : 0, 0, 100, 50), {category: "unspecified", outdoor: false, ordinal, name: {en: name}, short_name: {en: name[0]}, building_ids: [b]});
  const U = (id, level_id, category, g, name = null) => F(id, "unit", g, {category, level_id, name}), O = (id, level_id, category, a, b) => F(id, "opening", {type: "LineString", coordinates: [at(...a), at(...b)]}, {category, level_id, name: null});
  return {level: C([L("L1", 1, "First", "B1"), L("L0", 0, "Ground", "B1"), L("K0", 0, "Ground", "B2"), F("LX", "level", box(0, 0, 500, 500), {outdoor: true, ordinal: 0, name: null, building_ids: ["B1"]})]), building: C([F("B1", "building", null, {name: {en: "Lab block"}}), F("B2", "building", null, {name: {en: "Canteen"}})]),
    unit: C([U("w0", "L0", "walkway", box(0, 20, 100, 10)), U("r0", "L0", "laboratory", box(20, 30, 40, 20), {en: "Laser lab, Dr Secret"}), U("s0", "L0", "stairs", box(80, 10, 6, 6)), U("e0", "L0", "elevator", box(60, 10, 4, 4)), U("w1", "L1", "walkway", box(0, 20, 100, 10)), U("s1", "L1", "stairs", box(81, 11, 6, 6)), U("e1", "L1", "elevator", box(60, 10, 4, 4)), U("r1", "L1", "nonpublic", box(20, 30, 40, 20))]),
    opening: C([O("o1", "L0", "pedestrian.principal", [0, 24], [0, 26]), O("o2", "L0", "emergencyexit", [100, 24], [100, 26]), O("o3", "L0", "pedestrian", [40, 30], [41, 30]), O("o4", "K0", "emergencyexit", [300, 24], [300, 26])]),
    amenity: C([F("a1", "amenity", {type: "Point", coordinates: at(83, 22)}, {category: "mobilityrescue", unit_ids: ["w1"]})])};
}
