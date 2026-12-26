// What a visitor sees after scanning a QR code on the wall. The last map is kept on the phone, so it still opens with no internet.
import {$, h, store, call, keepFresh, imgUrl, when, googleButton} from "./lib.js?b=120";
import {graph, wayOut, nameOf, isDoor} from "./route.js?b=120"; import {flatRoute} from "./flat.js?b=120";
const q = new URLSearchParams(location.search), code = q.get("p") || "", KEY = "map." + code, AVOID = "avoid." + code; let d = null, spot = q.get("s") || "", stairs = store.get("nostairs") !== "1", offline = false, locked = false, drawn = "", fresh = () => {};
if ("serviceWorker" in navigator && isSecureContext) navigator.serviceWorker.register("sw.js").catch(() => {});
try { d = JSON.parse(store.get(KEY) || "null"); } catch { /* start fresh */ }
$("noStairs").checked = !stairs; $("noStairs").addEventListener("change", () => { stairs = !$("noStairs").checked; store.set("nostairs", stairs ? "" : "1"); draw(); });
$("where").addEventListener("change", () => { spot = $("where").value; draw(); scrollTo(0, 0); });

// What this person says is blocked. Only this phone goes around it, for 30 minutes. Everyone else waits for staff.
let avoid = {}; try { avoid = JSON.parse(store.get(AVOID) || "{}") || {}; } catch { /* none */ }
const around = () => Object.keys(avoid).filter(k => avoid[k] > Date.now() && d.map.points.some(p => p.id === k) && !d.closed.includes(k)), keepAvoid = () => store.set(AVOID, Object.keys(avoid).length ? JSON.stringify(avoid) : "");
$("clearAvoid").addEventListener("click", () => { avoid = {}; keepAvoid(); $("sent").textContent = ""; draw(); });
for (const b of $("kinds").children) b.addEventListener("click", async () => {
  const id = $("what").value, p = d?.map.points.find(x => x.id === id), kind = b.dataset.kind; if (!p) { $("sent").textContent = "Choose where first."; return; }
  if (kind !== "wrong") { avoid[id] = Date.now() + 1800000; keepAvoid(); draw(); } for (const x of $("kinds").children) x.disabled = true; $("sent").textContent = "Sending…";
  try { const r = await call("POST", `/p/${code}/report`, {point: id, kind}); $("sent").textContent = r.closed ? "Thank you. Staff already closed it." : "Thank you. Staff can see this now. If it's urgent, tell a staff member too."; if (r.closed) fresh(); }
  catch (e) { $("sent").textContent = (e.offline ? "This didn't reach staff, because there's no connection." : e.message) + " Tell a staff member."; }
  for (const x of $("kinds").children) x.disabled = false; if (kind !== "wrong") scrollTo(0, 0);
});

async function draw() {
  $("off").hidden = !!d || locked; $("page").hidden = !d; if (!d) return;
  const {map, closed} = d, F = new Map(map.floors.map(f => [f.id, f])), spots = map.points.filter(p => p.t === "spot"), at = map.points.find(p => p.id === spot), mine = around(), shut = [...closed, ...mine];
  $("leave").hidden = !d.alarm; document.title = `${d.alarm ? "Leave now" : "Way out"} · ${d.name}`;
  $("net").hidden = !offline && !locked; $("net").textContent = offline || locked ? `${offline ? "No connection." : "Sign in to see what changed."} This is the map from ${when(d.at)}. An exit may have closed since then, so follow the exit signs and staff.` : "";
  const key = JSON.stringify([d.published, closed, mine, d.alarm, spot, stairs, offline, locked, d.name, d.priv, d.guest]); if (key === drawn) return; drawn = key;
  $("place").textContent = d.name; $("where").replaceChildren(h("option", {value: ""}, "Choose where you are"), ...map.floors.map(f => h("optgroup", {label: f.name}, spots.filter(p => p.f === f.id).map(p => h("option", {value: p.id, selected: p.id === spot}, nameOf(p))))));
  $("by").textContent = `Map checked by ${d.approver}, ${when(d.published)}.`; $("signed").hidden = !d.priv || d.guest || !store.get("session"); $("anon").hidden = !$("signed").hidden;
  $("avoid").hidden = !mine.length; $("avoidText").textContent = mine.length ? `You reported ${mine.map(id => nameOf(map.points.find(p => p.id === id))).join(", ")}.` + (spot ? " This way out goes around it." : "") : "";
  const doors = d.alarm ? [] : map.points.filter(p => isDoor(p) && p.g && !closed.includes(p.id)), r = at && wayOut(graph(map), shut, at.id, {stepFree: !stairs}); $("getThere").hidden = !doors.length; if (!at) $("getThere").open = true;
  $("doors").replaceChildren(...doors.map(p => h("li", {}, h("span", {}, nameOf(p), p.s ? h("small", {cls: "muted", text: " · has steps"}) : null), h("div", {cls: "acts"}, h("a", {cls: "btn mini", target: "_blank", rel: "noopener noreferrer", href: `https://www.google.com/maps/dir/?api=1&travelmode=walking&destination=${p.g.join("%2C")}`, "aria-label": `Directions to ${nameOf(p)} in Google Maps`}, "Google Maps"), h("a", {cls: "btn mini", target: "_blank", rel: "noopener noreferrer", href: `https://maps.apple.com/?dirflg=w&daddr=${p.g.join("%2C")}`, "aria-label": `Directions to ${nameOf(p)} in Apple Maps`}, "Apple Maps")))));
  // What can be reported: the way they're on comes first.
  const on = new Set(r?.ids || []), can = map.points.filter(p => !["spot", "lift"].includes(p.t) && (p.t !== "path" || p.n) && !closed.includes(p.id)), was = $("what").value, opt = p => h("option", {value: p.id, selected: p.id === was}, `${nameOf(p)}, ${F.get(p.f).name}`), first = can.filter(p => on.has(p.id));
  $("what").replaceChildren(h("option", {value: ""}, "Choose the exit, stairs or corridor"), first.length ? h("optgroup", {label: "On your way out"}, first.map(opt)) : "", h("optgroup", {label: first.length ? "Somewhere else" : "In this building"}, can.filter(p => !on.has(p.id)).map(opt)));
  if (!at) { $("title").textContent = "Where are you?"; $("steps").replaceChildren(); $("maps").replaceChildren(); $("none").hidden = true; $("whereBox").open = true; return; }
  if (!r && mine.length) $("avoidText").textContent = "That's because of what you reported. If it's open after all, tap here."; $("title").textContent = r ? `Your way out from ${nameOf(at)}` : `You're at ${nameOf(at)}`; $("none").hidden = !!r;
  $("steps").replaceChildren(...(r ? r.steps.map(x => h("li", {text: x.text})) : [])); if (!r) { $("maps").replaceChildren(); return; }
  const parts = []; for (const id of r.ids) { const p = map.points.find(x => x.id === id); if (!parts.length || parts.at(-1).f !== p.f) parts.push({f: p.f, ids: []}); parts.at(-1).ids.push(id); }
  const show = parts.filter((p, i) => p.ids.length > 1 || i === 0 || i === parts.length - 1), out = [];     // a landing you only pass isn't shown
  for (const p of show) { const f = F.get(p.f); out.push(h("p", {cls: "flatcap", text: f.name}), h("div", {cls: "flat"}, flatRoute(map, f, p.ids, await imgUrl(f.img), {first: p === parts[0], last: p === parts.at(-1), kind: r.kind, closed: shut}))); }
  if (key === drawn) $("maps").replaceChildren(...out);
}

// A private map: the people who work there sign in once. A map already on this phone stays readable until they do.
let asked = false; async function lock(message) {
  locked = true; $("join").hidden = false; $("joinText").textContent = message;
  if (!asked) { asked = true; try { await googleButton($("google"), () => { $("joinText").textContent = "Opening the map…"; fresh(); }, e => { $("joinText").textContent = e.message; }); } catch (e) { asked = false; $("joinText").textContent = message + " " + e.message; } }
}
const forget = () => { d = null; drawn = ""; store.set(KEY, ""); };
$("signOut").addEventListener("click", () => { store.set("session", ""); forget(); location.reload(); });
draw();
if (!/^[a-z0-9]{8}$/.test(code)) $("offText").textContent = "This link isn't complete. Scan the QR code again, or follow the exit signs.";
else {
  fresh = keepFresh(async () => {
    try {
      const n = d && !offline && !locked ? await call("GET", `/p/${code}/now`) : null;
      if (n && n.map === d.published) Object.assign(d, n, {map: d.map}); else d = await call("GET", "/p/" + code);
      offline = locked = false; $("join").hidden = true; store.set(KEY, d.guest ? "" : JSON.stringify(d));       // a private map opened by an emergency isn't kept
    } catch (e) {
      if (e.status === 401 && e.private) { if (!d?.priv || d.guest) forget(); offline = false; lock(e.message); }
      else if (e.status === 403 && e.private) { forget(); offline = false; lock(e.message); }
      else if (e.status === 404) { forget(); locked = false; $("join").hidden = true; $("offText").textContent = e.message; }
      else { offline = true; if (!d) $("offText").textContent = "No connection. Follow the green exit signs and staff. Don't use the lifts."; }
    }
    await draw(); return d?.alarm ? 8 : offline ? 6 : 25;
  });
  addEventListener("online", fresh);
}
