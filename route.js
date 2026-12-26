// Finds the way out. Shared by the pages and the server, so everyone gets the same answer.
//   * lifts are never part of a way out;
//   * a closed point is never walked through or used as an exit;
//   * nobody is sent up if there is an open way out on their floor or below, and never up and then down again;
//   * for people who can't use stairs: an open door without steps, or else an open safe waiting place;
//   * if there is no open way, it says so. It never guesses.
// map: {floors: [{id, name, h, m, img}], lowest floor first; points: [{id, f, x, y, t, n, s, g}]; paths: [[id, id]]}
// x runs from 0 to 1 across the floor picture, y uses the same scale, h is the picture's height, m its width in metres.
export const TYPES = {exit: "Exit", entry: "Entrance", stairs: "Stairs", lift: "Lift", refuge: "Safe waiting place", spot: "QR code spot", path: "Corridor"};
export const LIMIT = {points: 600, paths: 1500, floors: 12};
const STAIR_COST = 15;                                       // metres of walking that one floor of stairs counts as
const text = (s, n) => (typeof s === "string" ? s : "").replace(/[\u0000-\u001F\u007F\u200B-\u200F\u202A-\u202E\u2066-\u2069]/g, " ").replace(/\s+/g, " ").trim().slice(0, n);
const idOk = s => typeof s === "string" && /^[a-z0-9]{4,12}$/.test(s);
export const nameOf = p => p.n || TYPES[p.t];

// Keeps only what a map may hold. Anything else sent in is dropped. Returns null when it isn't a map.
export function cleanMap(m) {
  if (!m || !Array.isArray(m.floors) || !Array.isArray(m.points) || !Array.isArray(m.paths)) return null;
  if (m.floors.length > LIMIT.floors || m.points.length > LIMIT.points || m.paths.length > LIMIT.paths) return null;
  const floors = [], points = [], paths = [], F = new Map(), P = new Map(), seen = new Set(), num = (v, lo, hi) => (Number.isFinite(v) ? Math.min(hi, Math.max(lo, v)) : lo);
  for (const f of m.floors) {
    if (!f || !idOk(f.id) || F.has(f.id)) return null;
    const c = {id: f.id, name: text(f.name, 30) || "Floor", h: +num(f.h, 0.2, 5).toFixed(4), m: Math.round(num(f.m, 5, 2000)), img: /^[a-f0-9]{24}$/.test(f.img) ? f.img : ""};
    F.set(c.id, c); floors.push(c);
  }
  for (const p of m.points) {
    if (!p || !idOk(p.id) || P.has(p.id) || !F.has(p.f) || !Object.hasOwn(TYPES, p.t)) return null;
    const c = {id: p.id, f: p.f, x: +num(p.x, 0, 1).toFixed(4), y: +num(p.y, 0, F.get(p.f).h).toFixed(4), t: p.t, n: text(p.n, 40)};
    if (p.s && isDoor(p)) c.s = 1;
    if (isDoor(p) && Array.isArray(p.g) && p.g.length === 2 && Math.abs(p.g[0]) <= 90 && Math.abs(p.g[1]) <= 180 && p.g.every(Number.isFinite)) c.g = p.g.map(v => +v.toFixed(6));   // where the door is outside, for directions
    P.set(c.id, c); points.push(c);
  }
  for (const e of m.paths) {
    if (!Array.isArray(e) || !P.has(e[0]) || !P.has(e[1]) || e[0] === e[1] || P.get(e[0]).f !== P.get(e[1]).f) continue;
    const k = [e[0], e[1]].sort().join(); if (!seen.has(k)) { seen.add(k); paths.push([e[0], e[1]]); }
  }
  return {floors, points, paths};
}

// Stairs with the same name on the next floor that has them are one staircase.
export function stairLinks(map) {
  const at = new Map(map.floors.map((f, i) => [f.id, i])), by = new Map(), out = [];
  for (const p of map.points) if (p.t === "stairs" && p.n) { const k = p.n.toLowerCase(); by.set(k, [...(by.get(k) || []), p]); }
  for (const list of by.values()) { list.sort((a, b) => at.get(a.f) - at.get(b.f)); for (let i = 1; i < list.length; i++) if (list[i].f !== list[i - 1].f) out.push([list[i - 1].id, list[i].id, at.get(list[i].f) - at.get(list[i - 1].f)]); }
  return out;
}

export function graph(map) {
  const P = new Map(map.points.map(p => [p.id, p])), F = new Map(map.floors.map((f, i) => [f.id, {...f, i}])), near = new Map(map.points.map(p => [p.id, []]));
  const join = (a, b, d, stairs) => { near.get(a).push({to: b, d, stairs}); near.get(b).push({to: a, d, stairs}); };
  for (const [a, b] of map.paths) { const p = P.get(a), q = P.get(b); if (p && q) join(a, b, Math.hypot(p.x - q.x, p.y - q.y) * F.get(p.f).m, false); }
  for (const [a, b, n] of stairLinks(map)) join(a, b, STAIR_COST * n, true);
  return {map, P, F, near};
}

export const isDoor = p => p.t === "exit" || p.t === "entry";
// The shortest open way out from one point. The person can already be standing at a closed point, so only the start may be closed.
export function wayOut(g, closed, start, {stepFree = false} = {}) {
  const shut = closed instanceof Set ? closed : new Set(closed || []);
  if (!g.P.has(start)) return null;
  const search = (goal, dir) => {
    const dist = new Map([[start, 0]]), from = new Map(), done = new Set();
    for (;;) {
      let u = null, best = Infinity; for (const [k, d] of dist) if (!done.has(k) && d < best) { best = d; u = k; }
      if (u === null) return null;
      done.add(u); const p = g.P.get(u);
      if (goal(p) && !shut.has(u)) { const ids = [u]; while (from.has(ids[0])) ids.unshift(from.get(ids[0])); return {ids, metres: Math.round(best)}; }
      for (const e of g.near.get(u)) {
        const q = g.P.get(e.to);
        if (shut.has(e.to) || q.t === "lift" || (e.stairs && (stepFree || Math.sign(g.F.get(q.f).i - g.F.get(p.f).i) !== dir))) continue;
        const d = best + e.d; if (d < (dist.get(e.to) ?? Infinity)) { dist.set(e.to, d); from.set(e.to, u); }
      }
    }
  };
  const door = p => isDoor(p) && !(stepFree && p.s);
  let r = search(door, -1) || (stepFree ? null : search(door, 1)), kind = "exit";
  if (!r && stepFree) { r = search(p => p.t === "refuge", 0); kind = "refuge"; }
  return r && {...r, kind, end: r.ids[r.ids.length - 1], steps: say(g, r.ids, kind)};
}

// The way out in words: only named places, stairs and the door. No "left" or "right", because the picture may be turned.
function say(g, ids, kind) {
  const out = [], pts = ids.map(i => g.P.get(i)), last = pts.length - 1;
  for (let i = 1; i <= last; i++) {
    const p = pts[i], was = pts[i - 1];
    if (p.f !== was.f) {
      let j = i; while (j < last && pts[j + 1].f !== pts[j].f) j++;
      out.push({f: was.f, text: `Take ${nameOf(was)} ${g.F.get(pts[j].f).i < g.F.get(was.f).i ? "down" : "up"} to ${g.F.get(pts[j].f).name}`, to: pts[j].f}); i = j;
      if (i === last) break; continue;
    }
    if (i === last) out.push({f: p.f, text: kind === "refuge" ? `Wait at ${nameOf(p)} and tell staff you're there` : `Leave by ${nameOf(p)}`});
    else if (p.n && p.t !== "path" && p.t !== "spot" && !(p.t === "stairs" && pts[i + 1].f !== p.f) && !isDoor(p) && p.t !== "refuge") out.push({f: p.f, text: `Go past ${p.n}`});
  }
  if (!last) out.push({f: pts[0].f, text: kind === "refuge" ? `Wait at ${nameOf(pts[0])} and tell staff you're there` : `Leave by ${nameOf(pts[0])}`});
  return out;
}

// What to fix before a map is published. "stop" can't be published, "look" should be checked by the fire safety officer.
export function check(map) {
  const g = graph(map), out = [], stop = t => out.push({level: "stop", text: t}), look = t => out.push({level: "look", text: t});
  const spots = map.points.filter(p => p.t === "spot"), fl = p => g.F.get(p.f).name;
  if (!map.floors.length) stop("Add a floor.");
  if (!map.points.some(isDoor)) stop("Mark at least one exit.");
  if (!spots.length) stop("Mark at least one QR code spot, where people will scan.");
  const stairs = new Map(); for (const p of map.points) if (p.t === "stairs") { if (!p.n) look(`Some stairs on ${fl(p)} have no name. Give them the same name on every floor, so they join up.`); else stairs.set(p.n.toLowerCase(), [...(stairs.get(p.n.toLowerCase()) || []), p]); }
  for (const list of stairs.values()) if (list.length === 1) look(`${list[0].n} is only on ${fl(list[0])}. Mark it on the next floor too, with the same name.`);
  for (const s of spots) {
    if (!s.n) look(`A QR code spot on ${fl(s)} has no name.`);
    const r = wayOut(g, [], s.id), where = `${s.n || "a QR code spot"} (${fl(s)})`;
    if (!r) { stop(`There is no way out from ${where}. Join it to an exit.`); continue; }
    const weak = r.ids.slice(1).find(id => !wayOut(g, [id], s.id));
    if (weak) { const w = g.P.get(weak); look(`From ${where} there is only one way out. If ${w.n || "a corridor point on the way"} is blocked, there's no other.`); }
    if (!wayOut(g, [], s.id, {stepFree: true})) look(`From ${where} there is no way for someone who can't use stairs. Mark a safe waiting place.`);
  }
  return out;
}
