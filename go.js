// What a visitor sees after scanning a QR code on the wall. The last map is kept on the phone, so it still opens with no internet.
import {$, h, store, call, keepFresh, imgUrl, when, twice} from "./lib.js?b=100";
import {graph, wayOut, nameOf} from "./route.js?b=100"; import {flatRoute} from "./flat.js?b=100";
const q = new URLSearchParams(location.search), code = q.get("p") || "", KEY = "map." + code; let d = null, spot = q.get("s") || "", stairs = store.get("nostairs") !== "1", offline = false, drawn = "";
if ("serviceWorker" in navigator && isSecureContext) navigator.serviceWorker.register("sw.js").catch(() => {});
try { d = JSON.parse(store.get(KEY) || "null"); } catch { /* start fresh */ }
$("noStairs").checked = !stairs; $("noStairs").addEventListener("change", () => { stairs = !$("noStairs").checked; store.set("nostairs", stairs ? "" : "1"); draw(); });
$("where").addEventListener("change", () => { spot = $("where").value; draw(); scrollTo(0, 0); });
async function draw() {
  $("off").hidden = !!d; if (!d) return;
  $("page").hidden = false; const {map, closed} = d, F = new Map(map.floors.map(f => [f.id, f])), spots = map.points.filter(p => p.t === "spot"), at = map.points.find(p => p.id === spot);
  $("leave").hidden = !d.alarm; document.title = `${d.alarm ? "Leave now" : "Way out"} · ${d.name}`;
  $("net").hidden = !offline; $("net").textContent = offline ? `No connection. This is the map from ${when(d.at)}. An exit may have closed since then, so follow the exit signs and staff.` : "";
  const key = JSON.stringify([d.published, closed, d.alarm, spot, stairs, offline, d.name]); if (key === drawn) return; drawn = key;
  $("place").textContent = d.name; $("where").replaceChildren(h("option", {value: ""}, "Choose where you are"), ...map.floors.map(f => h("optgroup", {label: f.name}, spots.filter(p => p.f === f.id).map(p => h("option", {value: p.id, selected: p.id === spot}, nameOf(p))))));
  $("by").textContent = `Map checked by ${d.approver}, ${when(d.published)}.`;
  if (!at) { $("title").textContent = "Where are you?"; $("steps").replaceChildren(); $("maps").replaceChildren(); $("none").hidden = true; $("whereBox").open = true; return; }
  const r = wayOut(graph(map), closed, at.id, {stepFree: !stairs}); $("title").textContent = r ? `Your way out from ${nameOf(at)}` : `You're at ${nameOf(at)}`; $("none").hidden = !!r;
  $("steps").replaceChildren(...(r ? r.steps.map(x => h("li", {text: x.text})) : [])); if (!r) { $("maps").replaceChildren(); return; }
  const parts = []; for (const id of r.ids) { const p = map.points.find(x => x.id === id); if (!parts.length || parts.at(-1).f !== p.f) parts.push({f: p.f, ids: []}); parts.at(-1).ids.push(id); }
  const show = parts.filter((p, i) => p.ids.length > 1 || i === 0 || i === parts.length - 1), out = [];     // a landing you only pass isn't shown
  for (const p of show) { const f = F.get(p.f); out.push(h("p", {cls: "flatcap", text: f.name}), h("div", {cls: "flat"}, flatRoute(map, f, p.ids, await imgUrl(f.img), {first: p === parts[0], last: p === parts.at(-1), kind: r.kind, closed}))); }
  if (key === drawn) $("maps").replaceChildren(...out);
}
draw();
if (!/^[a-z0-9]{8}$/.test(code)) $("offText").textContent = "This link isn't complete. Scan the QR code again, or follow the exit signs.";
else {
  const fresh = keepFresh(async () => {
    try {
      const n = d && !offline ? await call("GET", `/p/${code}/now`) : null;
      if (n && n.map === d.published && n.v === d.v) d.at = n.at; else if (n && n.map === d.published && !d.stale) Object.assign(d, n, {map: d.map}); else { const x = await call("GET", "/p/" + code); d = x; }
      offline = false; store.set(KEY, JSON.stringify(d));
    } catch (e) { if (e.status === 404 || e.status === 401) { d = null; store.set(KEY, ""); $("page").hidden = true; $("offText").textContent = e.status === 404 ? e.message : "This map link isn't complete. Scan the QR code again. In an emergency, follow the green exit signs and staff."; } else { offline = true; if (!d) $("offText").textContent = "No connection. Follow the green exit signs and staff. Don't use the lifts."; } }
    await draw(); return d?.alarm ? 8 : offline ? 6 : 25;
  });
  addEventListener("online", fresh);
}
