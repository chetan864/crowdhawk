// Brings in a building's own floor plan from an IMDF file (Apple's indoor map format, an open OGC community standard).
//   * the file is read on this device. Only a drawing of each floor and the points are sent to CrowdHawk;
//   * it brings in floors, emergency exits, main doors, stairs, lifts and rescue points. IMDF has no walking lines, so corridors are drawn by a person;
//   * names of rooms and people who use them are never read, because a private building may not want them on a map.
const MAX_FILE = 40e6, MAX_OUT = 60e6, NEED = ["level", "unit", "opening", "amenity", "building"];
const label = v => { if (!v || typeof v !== "object") return ""; const k = v.en ?? Object.values(v)[0]; return typeof k === "string" ? k.trim().slice(0, 40) : ""; };

// Reads the few files we need out of a zip, without any library.
export async function unzip(buf, wanted = NEED) {
  if (buf.byteLength > MAX_FILE) throw new Error("This file is too big. The most is 40 MB.");
  const d = new DataView(buf), out = {}, td = new TextDecoder(); let e = buf.byteLength - 22, total = 0;
  while (e >= 0 && d.getUint32(e, true) !== 0x06054b50) { if (buf.byteLength - e > 66000) e = 0; e--; }
  if (e < 0) throw new Error("This isn't a zip file. Choose the IMDF file (.zip) that your maps team exported.");
  let n = d.getUint16(e + 10, true), at = d.getUint32(e + 16, true);
  while (n-- > 0 && at + 46 <= buf.byteLength && d.getUint32(at, true) === 0x02014b50) {
    const how = d.getUint16(at + 10, true), size = d.getUint32(at + 20, true), len = d.getUint16(at + 28, true), local = d.getUint32(at + 42, true), name = td.decode(new Uint8Array(buf, at + 46, len));
    at += 46 + len + d.getUint16(at + 30, true) + d.getUint16(at + 32, true);
    const key = name.split("/").pop().toLowerCase().replace(/\.(geo)?json$/, ""); if (!wanted.includes(key) || name.startsWith("__MACOSX") || key in out) continue;
    const start = local + 30 + d.getUint16(local + 26, true) + d.getUint16(local + 28, true), raw = new Blob([new Uint8Array(buf, start, size)]);
    if (how !== 0 && how !== 8) throw new Error("This zip is packed in a way we can't read. Zip the files again and retry.");
    const r = (how ? raw.stream().pipeThrough(new DecompressionStream("deflate-raw")) : raw.stream()).getReader(), parts = [];
    for (;;) { const {done, value} = await r.read(); if (done) break; total += value.length; if (total > MAX_OUT) { r.cancel(); throw new Error("This file is too big once it's unpacked."); } parts.push(value); }
    try { out[key] = JSON.parse(await new Blob(parts).text()); } catch { throw new Error(`The ${key} part of this file is damaged.`); }
  }
  return out;
}

const list = x => (Array.isArray(x?.features) ? x.features.filter(f => f && typeof f === "object" && f.properties) : []);
const polys = g => (g?.type === "Polygon" ? [g.coordinates] : g?.type === "MultiPolygon" ? g.coordinates : []);
const pair = c => Array.isArray(c) && Number.isFinite(c[0]) && Number.isFinite(c[1]);
const middle = cs => { const b = [Infinity, Infinity, -Infinity, -Infinity]; for (const c of cs) if (pair(c)) { b[0] = Math.min(b[0], c[0]); b[1] = Math.min(b[1], c[1]); b[2] = Math.max(b[2], c[0]); b[3] = Math.max(b[3], c[1]); } return b[0] <= b[2] ? [(b[0] + b[2]) / 2, (b[1] + b[3]) / 2] : null; };
export function buildings(files) {
  const levels = list(files.level).filter(l => l.properties.outdoor !== true), names = new Map(list(files.building).map(b => [b.id, label(b.properties.name)])), ids = [...new Set(levels.flatMap(l => l.properties.building_ids || []))];
  return ids.map((id, i) => ({id, name: names.get(id) || `Building ${i + 1}`, floors: levels.filter(l => (l.properties.building_ids || []).includes(id)).length}));
}

// Turns one building into CrowdHawk floors and points. "draw" holds each floor's outlines, for making its picture.
export function readImdf(files, building, uid) {
  let levels = list(files.level).filter(l => l.properties.outdoor !== true && polys(l.geometry).length && (!building || (l.properties.building_ids || []).includes(building)));
  if (!levels.length) throw new Error("No floors were found. Check that this is an IMDF file with level.geojson in it.");
  levels.sort((a, b) => (a.properties.ordinal || 0) - (b.properties.ordinal || 0));
  if (levels.length > 12) throw new Error(`This building has ${levels.length} floors. CrowdHawk takes up to 12. Email us for bigger buildings.`);
  // Degrees to metres, on one shared frame so the floors sit exactly above each other.
  const all = levels.flatMap(l => polys(l.geometry).flat(2).filter(pair)), lat = middle(all)?.[1]; if (lat === undefined) throw new Error("The floors in this file have no shape.");
  const kx = 111320 * Math.cos(lat * Math.PI / 180), ky = 110574, M = c => [c[0] * kx, -c[1] * ky];
  const flat = all.map(M), pad = 3; let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity; for (const [x, y] of flat) { x0 = Math.min(x0, x); x1 = Math.max(x1, x); y0 = Math.min(y0, y); y1 = Math.max(y1, y); }
  x0 -= pad; y0 -= pad; x1 += pad; y1 += pad; let w = x1 - x0, t = y1 - y0;
  if (w > 2000 || t > 2000) throw new Error("This building is wider than 2 km. Choose one building at a time.");
  if (w < t / 4) { x0 -= (t / 4 - w) / 2; w = t / 4; } if (t < w / 4) { y0 -= (w / 4 - t) / 2; t = w / 4; }      // very long buildings still get a usable picture
  const U = c => { const [x, y] = M(c); return [(x - x0) / w, (y - y0) / w]; }, inside = p => p && p[0] >= 0 && p[0] <= 1 && p[1] >= 0 && p[1] <= t / w;
  const floors = [], points = [], draw = {}, by = new Map();
  for (const l of levels) { const f = {id: uid(), name: label(l.properties.name) || `Level ${l.properties.ordinal ?? floors.length}`, h: t / w, m: Math.round(w), img: ""}; floors.push(f); by.set(l.id, f); draw[f.id] = {outline: polys(l.geometry).map(p => p.map(r => r.filter(pair).map(U))), units: []}; }
  const add = (f, c, type, n, extra) => { const q = c && U(c); if (inside(q)) points.push({id: uid(), f: f.id, x: q[0], y: q[1], t: type, n, ...extra}); }, counts = {}, next = (k, word) => `${word} ${counts[k] = (counts[k] || 0) + 1}`;
  const stairs = [];
  for (const u of list(files.unit)) {
    const f = by.get(u.properties.level_id), g = polys(u.geometry); if (!f || !g.length) continue; const cat = u.properties.category, c = middle(g.flat(2));
    draw[f.id].units.push({kind: cat === "stairs" || cat === "steps" ? "stairs" : cat === "walkway" || cat === "lobby" ? "walk" : cat === "opentobelow" ? "hole" : "room", rings: g.map(p => p.map(r => r.filter(pair).map(U)))});
    if (cat === "stairs" && c) stairs.push({f, c, m: M(c), n: label(u.properties.name)}); if (cat === "elevator") add(f, c, "lift", "Lift");
  }
  // Stairs above each other are one staircase, so they get one name.
  const wells = []; for (const s of stairs) { const near = wells.find(k => !k.some(o => o.f === s.f) && k.some(o => Math.hypot(o.m[0] - s.m[0], o.m[1] - s.m[1]) < 8)); if (near) near.push(s); else wells.push([s]); }
  const used = new Set(); wells.forEach((k, i) => { let n = k.map(s => s.n).find(Boolean) || ""; if (!n || used.has(n.toLowerCase())) n = `Stairs ${i < 26 ? String.fromCharCode(65 + i) : i + 1}`; used.add(n.toLowerCase()); for (const s of k) add(s.f, s.c, "stairs", n); });
  for (const o of list(files.opening)) {
    const f = by.get(o.properties.level_id), cat = o.properties.category, c = o.geometry?.type === "LineString" && middle(o.geometry.coordinates); if (!f || !c) continue;
    const g = {g: [+c[1].toFixed(6), +c[0].toFixed(6)]}, n = label(o.properties.name);
    if (cat === "emergencyexit") add(f, c, "exit", n || next("exit", "Exit"), g); else if (cat === "pedestrian.principal") add(f, c, "entry", n || next("entry", "Entrance"), g);
  }
  for (const a of list(files.amenity)) if (a.properties.category === "mobilityrescue" && pair(a.geometry?.coordinates)) for (const u of a.properties.unit_ids || []) { const f = by.get(list(files.unit).find(x => x.id === u)?.properties.level_id); if (f) { add(f, a.geometry.coordinates, "refuge", next("safe", "Safe place")); break; } }
  if (points.length > 500) throw new Error("This building has too many doors and stairs for one map. Email us for bigger buildings.");
  return {floors, points, paths: [], draw};
}

// The picture of one floor: rooms, walkways and stairs, with no names on it.
export function paint(canvas, floor, shapes, width = 1600) {
  const W = floor.h > 1 ? Math.round(width / floor.h) : width, x = canvas.getContext("2d"); canvas.width = W; canvas.height = Math.round(W * floor.h);
  const fill = (rings, color, line, lw) => { x.beginPath(); for (const r of rings) { r.forEach(([a, b], i) => (i ? x.lineTo(a * W, b * W) : x.moveTo(a * W, b * W))); x.closePath(); } x.fillStyle = color; x.fill("evenodd"); if (line) { x.strokeStyle = line; x.lineWidth = lw; x.stroke(); } };
  x.fillStyle = "#fff"; x.fillRect(0, 0, W, canvas.height); for (const p of shapes.outline) fill(p, "#fbfcfb", "#56655d", 5);
  const c = {room: "#e9eeeb", walk: "#fff", stairs: "#f4e6c8", hole: "#d3dad6"}; for (const u of shapes.units) for (const p of u.rings) fill(p, c[u.kind], "#93a29a", 2);
}
