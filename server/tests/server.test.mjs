import test from "node:test"; import assert from "node:assert/strict"; import {purge, DAY} from "../worker.js"; import {world, MALL, JPG, PAY} from "./world.mjs";
const eq = assert.equal;
test("visitors see only a published map, and drafts never change it", async () => {
  const w = world(), {tok, p} = await w.open(); eq((await w.call("", "GET", "/p/" + p.pub)).code, 404);
  const d = await w.call(tok, "PUT", `/places/${p.id}/draft`, {map: MALL, rev: 0}); eq(d.rev, 1); eq((await w.call("", "GET", "/p/" + p.pub)).code, 404);
  for (const b of [{rev: 1}, {rev: 1, approver: "Officer Rao"}, {rev: 1, approver: "  ", checked: true}, {rev: 1, approver: "Officer Rao", checked: "yes"}]) eq((await w.call(tok, "POST", `/places/${p.id}/publish`, b)).code, 400);
  eq((await w.call(tok, "POST", `/places/${p.id}/publish`, {rev: 0, approver: "Officer Rao", checked: true})).code, 409);
  const live = await w.call(tok, "POST", `/places/${p.id}/publish`, {rev: 1, approver: "Officer Rao", checked: true}); eq(live.changed, false);
  let v = await w.call("", "GET", "/p/" + p.pub); eq(v.approver, "Officer Rao"); eq(v.map.points.length, 11);
  await w.call(tok, "PUT", `/places/${p.id}/draft`, {map: {floors: MALL.floors, points: [], paths: []}, rev: 1}); v = await w.call("", "GET", "/p/" + p.pub); eq(v.map.points.length, 11);
  eq((await w.call(tok, "POST", `/places/${p.id}/publish`, {rev: 2, approver: "Officer Rao", checked: true})).code, 409, "no exits");
  assert.ok(!JSON.stringify(v).includes("@"), "no email reaches visitors"); assert.ok(!("draft" in v));
});
test("closing an exit reaches visitors at once, and two at the same moment both count", async () => {
  const w = world(), {tok, p, see} = await w.live(), shut = (id, closed = true, t = tok) => w.call(t, "POST", `/places/${p.id}/points/${id}`, {closed});
  await w.call(tok, "POST", `/places/${p.id}/staff`, {email: "ben@example.com"}); const ben = await w.staff("ben");
  await Promise.all([shut("gate1"), shut("sb11", true, ben), shut("gate1", true, ben)]); assert.deepEqual((await see()).closed.sort(), ["gate1", "sb11"]);
  const now = await w.call("", "GET", `/p/${p.pub}/now`); eq(now.closed.length, 2); eq(now.map, p.published); assert.ok(!("name" in now));
  await Promise.all([shut("gate1", false), shut("gate2")]); assert.deepEqual((await see()).closed.sort(), ["gate2", "sb11"]);
  eq((await shut("info")).code, 400); eq((await shut("nope")).code, 404);
  const log = (await w.call(tok, "GET", "/places/" + p.id)).log; eq(log.length, 5); assert.ok(log.some(l => l.who === "ben@example.com"));
  assert.ok(log.some(l => l.what === "Closed Gate 1 (Ground floor)"));
});
test("leave now, on and off", async () => { const w = world(), {tok, p, see} = await w.live(); eq((await see()).alarm, false); await w.call(tok, "POST", `/places/${p.id}/alarm`, {on: true}); eq((await see()).alarm, true); await w.call(tok, "POST", `/places/${p.id}/alarm`, {on: true}); eq((await w.call(tok, "GET", "/places/" + p.id)).log.length, 2); await w.call(tok, "POST", `/places/${p.id}/alarm`, {on: false}); eq((await see()).alarm, false); });
test("publishing again keeps closed exits closed", async () => {
  const w = world(), {tok, p, see} = await w.live(); await w.call(tok, "POST", `/places/${p.id}/points/gate1`, {closed: true}); await w.call(tok, "POST", `/places/${p.id}/points/safe`, {closed: true});
  const map = structuredClone(MALL); map.points = map.points.filter(x => x.id !== "safe"); map.paths = map.paths.filter(x => !x.includes("safe")); const d = await w.call(tok, "PUT", `/places/${p.id}/draft`, {map, rev: 1});
  await w.call(tok, "POST", `/places/${p.id}/publish`, {rev: d.rev, approver: "Officer Rao", checked: true}); assert.deepEqual((await see()).closed, ["gate1"]);
});
test("who may do what", async () => {
  const w = world(), {tok, p} = await w.live(), eve = await w.staff("eve"), P = "/places/" + p.id;
  for (const [m, path, b] of [["GET", P], ["PUT", P + "/draft", {map: MALL, rev: 1}], ["POST", P + "/publish", {rev: 1}], ["POST", P + "/points/gate1", {closed: true}], ["POST", P + "/alarm", {on: true}], ["POST", P + "/images", {data: JPG}], ["POST", P + "/staff", {email: "eve@example.com"}], ["POST", P + "/keys", {}], ["PATCH", P, {name: "x"}]]) { eq((await w.call(eve, m, path, b)).code, 403, path); eq((await w.call("", m, path, b)).code, 401, path); }
  await w.call(tok, "POST", P + "/staff", {email: "EVE@example.com"}); eq((await w.call(eve, "POST", P + "/points/gate1", {closed: true})).code, 200); eq((await w.call(eve, "PUT", P + "/draft", {map: MALL, rev: 1})).code, 403); eq((await w.call(eve, "GET", P)).draft, undefined); eq((await w.call(eve, "GET", P)).staff, undefined);
  eq((await w.call(tok, "GET", "/me", null, {Origin: "https://evil.example"})).code, 403);
});
test("two windows can't overwrite each other's map", async () => { const w = world(), {tok, p} = await w.open(), r = await Promise.all([1, 2, 3].map(() => w.call(tok, "PUT", `/places/${p.id}/draft`, {map: MALL, rev: 0}))); assert.deepEqual(r.map(x => x.code).sort(), [200, 409, 409]); });
test("floor pictures: real pictures only, and only the owner's own", async () => {
  const w = world(), {tok, p} = await w.open(), up = data => w.call(tok, "POST", `/places/${p.id}/images`, {data}), {id} = await up(JPG);
  const r = await w.fetch("/img/" + id); eq(r.headers.get("Content-Type"), "image/jpeg"); assert.match(r.headers.get("Cache-Control"), /immutable/); eq((await r.arrayBuffer()).byteLength, 9);
  for (const bad of ["data:image/svg+xml;base64,PHN2Zz4=", "data:image/jpeg;base64," + btoa("<script>alert(1)</script>"), "data:text/html;base64,AAAA", "", null]) eq((await up(bad)).code, 400); eq((await up("data:image/jpeg;base64,/9j/" + "A".repeat(900001))).code, 413);
  const other = await w.open("ben"), m = {floors: [{...MALL.floors[0], img: id}], points: [], paths: []}; await w.call(other.tok, "PUT", `/places/${other.p.id}/draft`, {map: m, rev: 0}); eq((await w.call(other.tok, "GET", "/places/" + other.p.id)).draft.floors[0].img, "");
  await w.call(tok, "PUT", `/places/${p.id}/draft`, {map: m, rev: 0}); eq((await w.call(tok, "GET", "/places/" + p.id)).draft.floors[0].img, id); const spare = (await up(JPG)).id;
  await purge(w.env.DB, w.now + 40 * DAY); eq((await w.fetch("/img/" + id)).status, 200); eq((await w.fetch("/img/" + spare)).status, 404);
});
test("free and Pro limits", async () => {
  const w = world(PAY), {tok, p} = await w.live(), big = structuredClone(MALL); big.floors.push({id: "topp", name: "Top", h: 0.6, m: 100}); const D = `/places/${p.id}/draft`;
  eq((await w.call(tok, "PUT", D, {map: big, rev: 1})).code, 409); eq((await w.call(tok, "POST", `/places/${p.id}/keys`, {})).code, 409); await w.call(tok, "POST", `/places/${p.id}/staff`, {email: "a@example.com"}); eq((await w.call(tok, "POST", `/places/${p.id}/staff`, {email: "b@example.com"})).code, 409);
  const c = await w.call(tok, "POST", `/places/${p.id}/checkout`, {plan: "month"}); eq(c.priceId, "pri_m"); for (const plan of ["constructor", "x", null]) eq((await w.call(tok, "POST", `/places/${p.id}/checkout`, {plan})).code, 409);
  eq((await w.event("transaction.completed", {id: "t1", subscription_id: "s1", items: [{price: {id: "pri_m"}}], custom_data: c.customData})).result, "pro"); eq((await w.event("transaction.completed", {id: "t9", items: [{price: {id: "other"}}]})).result, "not ours"); eq((await w.event("transaction.completed", {}, {secret: "bad"})).code, 401);
  eq((await w.call(tok, "PUT", D, {map: big, rev: 1})).code, 200); await w.call(tok, "POST", `/places/${p.id}/staff`, {email: "b@example.com"}); await w.call(tok, "POST", `/places/${p.id}/publish`, {rev: 2, approver: "Officer Rao", checked: true}); eq((await w.call(tok, "DELETE", "/me")).code, 409);
  // Pro ends: visitors keep the big map, and everyone on staff can still close an exit.
  await w.event("adjustment.created", {action: "refund", status: "approved", type: "full", subscription_id: "s1"}); const v = await w.call("", "GET", "/p/" + p.pub); eq(v.map.floors.length, 3); eq((await w.call(await w.staff("b"), "POST", `/places/${p.id}/points/gate1`, {closed: true})).code, 200); eq((await w.call(tok, "GET", "/places/" + p.id)).pro, false);
  eq((await w.call(tok, "POST", `/places/${p.id}/publish`, {rev: 2, approver: "Officer Rao", checked: true})).code, 409);
});
test("Pro isn't sold before the prices and the payment key are set", async () => { const w = world(), {tok, p} = await w.live(); eq((await w.call("", "GET", "/plans")).on, false); eq((await w.call(tok, "POST", `/places/${p.id}/checkout`, {plan: "month"})).code, 409); });
test("the API closes exits for a building's own systems", async () => {
  const w = world(), {api, tok, p, k, see} = await w.pro(); const s = await api("GET", "/place"); eq(s.points.length, 9); assert.ok(!s.points.some(x => x.type === "spot"));
  eq((await api("POST", "/points/gate1/close")).points.find(x => x.id === "gate1").closed, true); assert.deepEqual((await see()).closed, ["gate1"]); await api("POST", "/points/gate1/open"); assert.deepEqual((await see()).closed, []);
  eq((await api("POST", "/leave-now", {on: true})).leave_now, true); eq((await api("POST", "/leave-now", {on: "no"})).code, 400); eq((await see()).alarm, true);
  assert.ok((await w.call(tok, "GET", "/places/" + p.id)).log.some(l => l.who === "API: Fire panel"));
  eq((await api("GET", "/place", null, "chk_" + "x".repeat(43))).code, 401); eq((await w.call("", "GET", "/v1/place", null, {Authorization: "Bearer " + k})).code, 403, "from a web page"); eq((await api("GET", "/nothing")).code, 404);
  for (let i = 0; i < 70; i++) await api("GET", "/place"); eq((await api("GET", "/place")).code, 429); eq((await api("POST", "/points/gate2/close")).code, 200, "a closure still gets through");
  w.raw.exec("UPDATE places SET pro_until = 0"); eq((await api("GET", "/place")).code, 403); assert.ok(!JSON.stringify(w.raw.prepare("SELECT * FROM api_keys").all()).includes(k));
});
test("deleting an account removes everything", async () => { const w = world(), {tok, p} = await w.live(); await w.call(tok, "POST", `/places/${p.id}/images`, {data: JPG}); eq((await w.call(tok, "DELETE", "/me")).ok, true); for (const t of ["places", "images", "log", "staff", "users", "api_keys"]) eq(w.raw.prepare(`SELECT COUNT(*) AS n FROM ${t}`).get().n, 0, t); });
test("a quiet place is never deleted, because its QR codes stay on the wall", async () => { const w = world(), {see} = await w.live(); await purge(w.env.DB, w.now + 1500 * DAY); eq((await see()).code, 200); });
