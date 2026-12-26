import test from "node:test"; import assert from "node:assert/strict"; import {deflateRawSync} from "node:zlib"; import {readImdf, unzip, buildings} from "../../imdf.js"; import {cleanMap, check, wayOut, graph} from "../../route.js"; import {imdf} from "./world.mjs";
let n = 0; const uid = () => "id" + String(++n).padStart(4, "0"), eq = assert.equal;
export function zip(files) {                                  // a small zip, half packed and half not
  const parts = [], dir = []; let at = 0, i = 0;
  for (const [name, text] of Object.entries(files)) { const raw = Buffer.from(text), how = i++ % 2 ? 0 : 8, data = how ? deflateRawSync(raw) : raw, nm = Buffer.from(name), h = Buffer.alloc(30), c = Buffer.alloc(46);
    h.writeUInt32LE(0x04034b50, 0); h.writeUInt16LE(how, 8); h.writeUInt32LE(data.length, 18); h.writeUInt32LE(raw.length, 22); h.writeUInt16LE(nm.length, 26);
    c.writeUInt32LE(0x02014b50, 0); c.writeUInt16LE(how, 10); c.writeUInt32LE(data.length, 20); c.writeUInt32LE(raw.length, 24); c.writeUInt16LE(nm.length, 28); c.writeUInt32LE(at, 42);
    parts.push(h, nm, data); dir.push(c, nm); at += 30 + nm.length + data.length; }
  const d = Buffer.concat(dir), e = Buffer.alloc(22); e.writeUInt32LE(0x06054b50, 0); e.writeUInt16LE(i, 8); e.writeUInt16LE(i, 10); e.writeUInt32LE(d.length, 12); e.writeUInt32LE(at, 16);
  const b = Buffer.concat([...parts, d, e]); return b.buffer.slice(b.byteOffset, b.byteOffset + b.length);
}
test("floors, doors, stairs and lifts come in at the right place and size", async () => {
  const files = await unzip(zip(Object.fromEntries(Object.entries(imdf()).map(([k, v]) => [k + ".geojson", JSON.stringify(v)])))), b = buildings(files); assert.deepEqual(b.map(x => [x.name, x.floors]), [["Lab block", 2], ["Canteen", 1]]);
  const m = readImdf(files, b[0].id, uid), by = t => m.points.filter(p => p.t === t); assert.deepEqual(m.floors.map(f => f.name), ["Ground", "First"]);
  assert.ok(Math.abs(m.floors[0].m - 106) < 1, "100 m wide plus the edge: " + m.floors[0].m); assert.ok(Math.abs(m.floors[0].h - 56 / 106) < 0.01);
  eq(by("exit").length, 1); eq(by("entry").length, 1); eq(by("lift").length, 2); eq(by("refuge").length, 1); eq(new Set(by("stairs").map(p => p.n)).size, 1, "one staircase, one name"); eq(by("stairs").length, 2);
  const e = by("entry")[0]; assert.ok(e.x < 0.05, "the west door is on the left"); assert.ok(Math.abs(e.g[0] - 17.44) < 0.01 && Math.abs(e.g[1] - 78.38) < 0.01);
  assert.ok(by("stairs")[0].y < m.floors[0].h / 2, "north is up"); assert.ok(!JSON.stringify(m).includes("Dr Secret") && !JSON.stringify(m).includes("Laser lab"), "room names stay out");
  // It becomes a real map, and can't be published before a person draws the corridors.
  const c = cleanMap({floors: m.floors, points: [...m.points, {id: "spot", f: m.floors[1].id, x: 0.5, y: 0.2, t: "spot", n: "Desk"}], paths: []}); assert.ok(c); assert.ok(check(c).some(x => x.level === "stop")); eq(c.points.find(p => p.t === "entry").g.length, 2);
  const st = c.points.filter(p => p.t === "stairs"), up = st.find(p => p.f === c.floors[1].id), dn = st.find(p => p.f === c.floors[0].id); c.paths = [["spot", up.id], [dn.id, c.points.find(p => p.t === "entry").id]]; eq(wayOut(graph(c), [], "spot").steps.length, 2);
});
test("wrong or damaged files say what is wrong", async () => {
  await assert.rejects(unzip(new ArrayBuffer(10)), /isn't a zip/); await assert.rejects(unzip(new TextEncoder().encode("x".repeat(100)).buffer), /isn't a zip/);
  await assert.rejects(unzip(zip({"level.geojson": "{oops"})), /damaged/); assert.throws(() => readImdf({}, "", uid), /No floors/);
  const f = imdf(); for (const bad of [null, 5, "x", [], {features: [null, 1, {properties: null}, {properties: {level_id: "L0"}, geometry: null}, {properties: {level_id: "L0", category: "stairs"}, geometry: {type: "Polygon", coordinates: [[["a", null]]]}}]}]) for (const k of ["unit", "opening", "amenity", "building"]) assert.ok(readImdf({...f, [k]: bad}, "B1", uid).floors.length === 2, k);
  await assert.rejects(unzip(zip({"level.geojson": '{"a":"' + "0".repeat(61e6) + '"}'})), /too big once/);
  const far = imdf(); far.level.features[0].geometry.coordinates[0][1][0] = 90; assert.throws(() => readImdf(far, "B1", uid), /2 km/);
});
