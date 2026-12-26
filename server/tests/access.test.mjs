import test from "node:test"; import assert from "node:assert/strict"; import {purge, DAY, MEMBERS} from "../worker.js"; import {world, MALL} from "./world.mjs"; const eq = assert.equal;
const rep = (w, o, point, kind = "blocked", tok = "", ip = "1.1.1.1") => w.call(tok, "POST", `/p/${o.p.pub}/report`, {point, kind}, {"CF-Connecting-IP": ip});
test("a report changes nobody's way out until a staff member acts", async () => {
  const w = world(), o = await w.live(), P = "/places/" + o.p.id, get = () => w.call(o.tok, "GET", P), v = (await o.see()).v;
  await Promise.all([rep(w, o, "gate1"), rep(w, o, "gate1"), rep(w, o, "gate1", "locked"), rep(w, o, "sb11", "wrong")]);
  let s = await o.see(); eq(s.closed.length, 0); eq(s.v, v); assert.ok(!("reports" in s), "visitors don't see reports");
  let r = (await get()).reports; eq(r.length, 3); eq(r.find(x => x.point === "gate1" && x.kind === "blocked").n, 2);
  await w.call(o.tok, "POST", P + "/points/gate1", {closed: true}); r = (await get()).reports; assert.deepEqual(r.map(x => x.kind), ["wrong"], "closing it deals with the reports");
  eq((await rep(w, o, "gate1")).closed, true); eq((await get()).reports.length, 1);
  const a = await w.call(o.tok, "DELETE", `${P}/reports/${r[0].id}`); eq(a.reports.length, 0); assert.ok(a.log.some(l => l.what.startsWith("Checked a report: Stairs B")));
  eq((await w.call(o.tok, "DELETE", `${P}/reports/${r[0].id}`)).code, 200); eq((await get()).log.filter(l => l.what.startsWith("Checked")).length, 1);
});
test("bad, repeated and foreign reports", async () => {
  const w = world(), o = await w.live(), b = await w.live("ben"); for (const [pt, k] of [["info", "blocked"], ["nope", "blocked"], ["gate1", "constructor"], ["gate1", "<b>"], [null, "locked"], [{}, "wrong"]]) eq((await rep(w, o, pt, k)).code, 400);
  eq((await w.call("", "POST", "/p/zzzzzzzz/report", {point: "gate1", kind: "blocked"})).code, 404);
  let n = 0; for (let i = 0; i < 40; i++) n += (await rep(w, o, "gate2")).code === 200; eq(n, 30); eq((await rep(w, o, "gate2", "blocked", "", "2.2.2.2")).code, 200, "someone else still can"); assert.ok(!JSON.stringify(w.raw.prepare("SELECT * FROM hits").all()).includes("1.1.1.1"));
  const id = (await w.call(o.tok, "GET", "/places/" + o.p.id)).reports[0].id; eq((await w.call(b.tok, "DELETE", `/places/${o.p.id}/reports/${id}`)).code, 403); await w.call(b.tok, "DELETE", `/places/${b.p.id}/reports/${id}`); eq((await w.call(o.tok, "GET", "/places/" + o.p.id)).reports.length, 1, "another place can't clear it");
  const map = structuredClone(MALL); map.points = map.points.filter(x => x.id !== "gate2"); map.paths = map.paths.filter(x => !x.includes("gate2")); const d = await w.call(o.tok, "PUT", `/places/${o.p.id}/draft`, {map, rev: 1}); eq((await w.call(o.tok, "POST", `/places/${o.p.id}/publish`, {rev: d.rev, approver: "Officer Rao", checked: true})).reports.length, 0);
});
test("the API tells the building's own systems about reports", async () => { const w = world(), o = await w.pro(); await rep(w, o, "sa11"); const s = await o.api("GET", "/place"); eq(s.reports.length, 1); eq(s.reports[0].problem, "blocked"); eq(s.reports[0].times, 1); assert.ok(!("id" in s.reports[0])); });
test("a private map opens only for the right people", async () => {
  const w = world(), o = await w.pro(), A = `/places/${o.p.id}/access`, M = `/places/${o.p.id}/members`, see = tok => w.call(tok, "GET", "/p/" + o.p.pub), now = tok => w.call(tok, "GET", `/p/${o.p.pub}/now`);
  eq((await w.call(o.tok, "POST", A, {priv: true, domain: "tech.example"})).code, 400, "permission box"); for (const domain of ["gmail.com", "tech", "a b.com", "x@y@z.com"]) eq((await w.call(o.tok, "POST", A, {priv: true, allowed: true, domain})).code, 400);
  const on = await w.call(o.tok, "POST", A, {priv: true, allowed: true, domain: "@Tech.example"}); eq(on.priv, true); eq(on.domain, "tech.example");
  const add = await w.call(o.tok, "POST", M, {emails: "Guest@partner.example, bad one@@x\nguest@partner.example"}); assert.deepEqual(add.members, ["guest@partner.example"]); eq(add.bad.length, 2);
  const emp = await w.staff("mina@tech.example"), guest = await w.staff("guest@partner.example"), eve = await w.staff("eve@evil.example"), fake = await w.staff("mina@tech.example.evil.example");
  for (const f of [see, now]) { const r = await f(""); eq(r.code, 401); eq(r.private, true); assert.ok(!JSON.stringify(r).includes("City Mall")); eq((await f(eve)).code, 403); eq((await f(fake)).code, 403); eq((await f("junk")).code, 401); for (const t of [emp, guest, o.tok]) { const x = await f(t); eq(x.code, 200); eq(x.guest, false); } }
  eq((await rep(w, o, "gate1")).code, 401); eq((await rep(w, o, "gate1", "blocked", eve)).code, 403); eq((await rep(w, o, "gate1", "blocked", emp)).code, 200);
  await w.call(o.tok, "DELETE", M, {email: "guest@partner.example"}); eq((await see(guest)).code, 403, "removed at once");
  w.now += 8 * DAY; eq((await see(emp)).code, 401, "company accounts sign in again each week"); eq((await see(await w.staff("mina@tech.example"))).code, 200); eq((await see(o.tok)).code, 200);
  // An address at the company that Google doesn't run for the company isn't enough.
  w.raw.exec("UPDATE users SET hd = '' WHERE email = 'mina@tech.example'"); eq((await see(emp)).code, 403);
  await w.call(o.tok, "POST", `/places/${o.p.id}/alarm`, {on: true}); for (const t of ["", eve, emp, "junk"]) { const x = await see(t); eq(x.code, 200, "leave now opens it"); eq(x.guest, true); } eq((await see(o.tok)).guest, false); eq((await rep(w, o, "gate2")).code, 200);
  await w.call(o.tok, "POST", `/places/${o.p.id}/alarm`, {on: false}); eq((await see("")).code, 401);
  // Pro ends: the map must stay private, and the owner can still open it up.
  w.raw.exec("UPDATE places SET pro_until = 0"); eq((await see("")).code, 401); eq((await w.call(o.tok, "POST", M, {emails: "a@b.example"})).code, 409); eq((await w.call(o.tok, "POST", A, {priv: true, domain: ""})).code, 200); const off = await w.call(o.tok, "POST", A, {priv: false}); eq(off.priv, false); eq((await see("")).code, 200); eq((await w.call(o.tok, "POST", A, {priv: true, allowed: true})).code, 409);
});
test("only the owner changes who may open it, and the list has a limit", async () => {
  const w = world(), o = await w.pro(), eve = await w.staff("eve"); await w.call(o.tok, "POST", `/places/${o.p.id}/staff`, {email: "eve@example.com"}); for (const [m, x, b] of [["POST", "access", {priv: true, allowed: true}], ["GET", "members"], ["POST", "members", {emails: "a@b.example"}], ["DELETE", "members", {email: "a@b.example"}]]) eq((await w.call(eve, m, `/places/${o.p.id}/${x}`, b)).code, 403, x);
  eq((await w.call(eve, "GET", "/places/" + o.p.id)).domain, undefined); const many = n => Array.from({length: n}, (_, i) => `p${i}@b.example`).join("\n"); eq((await w.call(o.tok, "POST", `/places/${o.p.id}/members`, {emails: many(MEMBERS + 1)})).code, 409); eq((await w.call(o.tok, "POST", `/places/${o.p.id}/members`, {emails: many(MEMBERS)})).members.length, MEMBERS); eq((await w.call(o.tok, "POST", `/places/${o.p.id}/members`, {emails: many(3)})).code, 200); eq((await w.call(o.tok, "POST", `/places/${o.p.id}/members`, {emails: "new@b.example"})).code, 409);
});
test("old reports and people who only opened a map are cleared, owners and staff stay", async () => {
  const w = world(), o = await w.live(); await rep(w, o, "gate1"); await w.staff("mina@tech.example"); await w.staff("ben"); await w.call(o.tok, "POST", `/places/${o.p.id}/staff`, {email: "ben@example.com"}); await purge(w.env.DB, w.now + 61 * DAY);
  assert.deepEqual(w.raw.prepare("SELECT email FROM users ORDER BY email").all().map(x => x.email), ["asha@example.com", "ben@example.com"]); eq(w.raw.prepare("SELECT COUNT(*) AS n FROM reports").get().n, 0);
  await rep(w, o, "gate1"); await w.call(o.tok, "DELETE", "/me"); for (const t of ["reports", "members", "places"]) eq(w.raw.prepare(`SELECT COUNT(*) AS n FROM ${t}`).get().n, 0);
});
test("directions keep only a real position, and only on doors", async () => { const w = world(), {tok, p} = await w.open(), map = structuredClone(MALL); map.points[0].g = [17.4412345678, 78.38]; map.points[1].g = [999, 1]; map.points[2].g = [1, 2]; await w.call(tok, "PUT", `/places/${p.id}/draft`, {map, rev: 0}); const d = (await w.call(tok, "GET", "/places/" + p.id)).draft.points; assert.deepEqual(d[0].g, [17.441235, 78.38]); eq(d[1].g, undefined); eq(d[2].g, undefined); });
test("a live database upgrades to the same tables as a new one", async () => {
  const {DatabaseSync} = await import("node:sqlite"), {readFileSync} = await import("node:fs"), {execFileSync} = await import("node:child_process"), rd = f => readFileSync(new URL("../" + f, import.meta.url), "utf8"), a = new DatabaseSync(":memory:"), b = new DatabaseSync(":memory:"); a.exec(rd("schema.sql")); b.exec(execFileSync("git", ["show", "b8a4c39:server/schema.sql"], {encoding: "utf8"})); b.exec(rd("upgrade-1.1.sql"));
  const cols = d => d.prepare("SELECT m.name AS t, c.name AS c, c.type, c.dflt_value AS v FROM sqlite_master m, pragma_table_info(m.name) c WHERE m.type = 'table' ORDER BY 1, 2").all().map(x => ({...x})); assert.deepEqual(cols(a), cols(b));
});
