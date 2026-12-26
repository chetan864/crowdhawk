import test from "node:test"; import assert from "node:assert/strict"; import {graph, wayOut, check, cleanMap, stairLinks} from "../../route.js"; import {MALL} from "./world.mjs";
const eq = assert.equal, g = graph(MALL), go = (closed, from, o) => wayOut(g, closed, from, o), copy = () => structuredClone(MALL);
test("the nearest open way out, in words", () => {
  const r = go([], "shop"); assert.deepEqual(r.ids, ["shop", "sa11", "sa00", "gate1"]); assert.deepEqual(r.steps.map(s => s.text), ["Take stairs a down to Ground floor", "Leave by Gate 1"]); eq(r.metres, 55);
});
test("a closed exit, staircase or landing sends people the other way", () => {
  for (const c of ["gate1", "sa11", "sa00"]) eq(go([c], "shop").end, "gate2", c);
  eq(go(["gate1", "sb11"], "shop").end, "gate2");                               // down Stairs A, across, out by Gate 2
  eq(go(["gate1", "gate2"], "shop"), null); eq(go(["sa11", "sb11"], "shop"), null); eq(go(["info", "gate1"], "sa00"), null);
});
test("never up and down again, and up only from below ground", () => {
  const m = copy(); m.floors.unshift({id: "base", name: "Basement", h: 0.6, m: 100}); m.points.push({id: "car0", f: "base", x: 0.5, y: 0.3, t: "spot", n: "Car park"}, {id: "sabb", f: "base", x: 0.2, y: 0.3, t: "stairs", n: "Stairs A"}); m.paths.push(["car0", "sabb"]);
  const G = graph(m); assert.deepEqual(wayOut(G, [], "car0").steps.map(x => x.text), ["Take Stairs A up to Ground floor", "Leave by Gate 1"]); eq(wayOut(G, ["info", "gate1"], "car0"), null, "not up two floors and down again");
  m.points.push({id: "roof", f: "ffff", x: 0.46, y: 0.31, t: "exit", n: "Roof gate"}); m.paths.push(["info", "roof"], ["sa00", "gate1"]); eq(wayOut(graph(m), [], "sa00").end, "gate1");
  for (let i = 0; i < 1; i++) eq(wayOut(graph(m), ["gate1", "info"], "sa00"), null);
});
test("never a lift, even when it is the only way", () => { const r = go(["sa11", "sb11"], "shop"); eq(r, null); for (const p of MALL.points) for (const o of [{}, {stepFree: true}]) { const x = go([], p.id, o); assert.ok(!x || !x.ids.slice(1).some(i => i.startsWith("li")), p.id); } });
test("someone standing at a closed point still gets a way out, but not through it", () => { const r = go(["info"], "info"); eq(r.end, "gate1"); eq(go(["gate1"], "gate1").end, "gate2"); });
test("without stairs: a door with no steps, or a safe waiting place", () => {
  eq(go([], "info", {stepFree: true}).end, "gate1"); eq(go(["gate1"], "info", {stepFree: true}), null, "Gate 2 has steps");
  const up = go([], "shop", {stepFree: true}); eq(up.kind, "refuge"); eq(up.end, "safe"); assert.match(up.steps.at(-1).text, /^Wait at Room 12 and tell staff/); eq(go(["safe"], "shop", {stepFree: true}), null);
});
test("the answer is always the shortest one, checked against trying every way", () => {
  let seed = 7; const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
  for (let n = 0; n < 400; n++) {
    const N = 7, pts = Array.from({length: N}, (_, i) => ({id: "p00" + i, f: i % 2 ? "ffff" : "gfgf", x: rnd(), y: rnd() * 0.6, t: ["path", "exit", "stairs", "lift", "spot", "path", "stairs"][Math.floor(rnd() * 7)], n: rnd() < 0.5 ? "S" : "T"})), paths = [];
    for (let i = 0; i < N; i++) for (let j = i + 1; j < N; j++) if (rnd() < 0.5) paths.push([pts[i].id, pts[j].id]);
    const map = cleanMap({floors: MALL.floors, points: pts, paths}), G = graph(map), closed = pts.filter(() => rnd() < 0.2).map(p => p.id);
    const lvl = id => G.F.get(G.P.get(id).f).i, tryAll = dir => { let best = Infinity; const walk = (id, d, seen) => { const p = G.P.get(id); if (p.t === "exit" && !closed.includes(id)) best = Math.min(best, d); for (const e of G.near.get(id)) if (!seen.has(e.to) && !closed.includes(e.to) && G.P.get(e.to).t !== "lift" && (!e.stairs || Math.sign(lvl(e.to) - lvl(id)) === dir)) walk(e.to, d + e.d, new Set([...seen, e.to])); }; walk("p000", 0, new Set(["p000"])); return best; };
    let best = tryAll(-1); if (best === Infinity) best = tryAll(1); const r = wayOut(G, closed, "p000"); eq(r ? r.metres : Infinity, best === Infinity ? best : Math.round(best));
  }
});
test("checks before publishing", () => {
  const texts = m => check(m).map(x => x.level + " " + x.text);
  assert.ok(!check(MALL).some(x => x.level === "stop")); assert.deepEqual(texts({floors: [], points: [], paths: []}).filter(t => t.startsWith("stop")).length, 3);
  let m = copy(); m.paths = m.paths.filter(p => !p.includes("shop")); assert.ok(texts(m).some(t => /stop There is no way out from Food court/.test(t)));
  m = copy(); m.points = m.points.filter(p => p.id !== "gate2"); m.paths = m.paths.filter(p => !p.includes("gate2")); assert.ok(texts(m).some(t => /look From Food court .* only one way out\. If (Gate 1|Stairs A)/i.test(t)), texts(m).join("\n"));
  m = copy(); m.points = m.points.filter(p => p.id !== "sb00"); m.paths = m.paths.filter(p => !p.includes("sb00")); assert.ok(texts(m).some(t => /Stairs B is only on First floor/.test(t)));
  m = copy(); m.points = m.points.filter(p => p.id !== "safe"); m.paths = m.paths.filter(p => !p.includes("safe")); assert.ok(texts(m).some(t => /can't use stairs/.test(t)));
  eq(stairLinks(MALL).length, 2);
});
test("a map can't carry anything else in", () => {
  const m = copy(); m.points[0].n = "<img src=x onerror=alert(1)>\u202Eevil\n" + "x".repeat(99); m.points[0].x = 99; m.points[0].evil = 1; m.floors[0].img = "javascript:1"; m.paths.push(["gate1", "nope"], ["gate1", "shop"], ["sa00", "gate1"], "x"); const c = cleanMap(m);
  eq(c.points[0].x, 1); eq(c.points[0].evil, undefined); eq(c.points[0].n.length, 40); assert.ok(!/[\u202E\n]/.test(c.points[0].n)); eq(c.floors[0].img, ""); eq(c.paths.length, MALL.paths.length);
  for (const bad of [null, {}, {floors: [], points: [{}], paths: []}, {...copy(), points: [...MALL.points, MALL.points[0]]}, {...copy(), points: [{...MALL.points[0], t: "constructor"}]}, {...copy(), points: Array(601).fill(MALL.points[0])}]) eq(cleanMap(bad), null);
});
