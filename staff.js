import {$, h, store, call, toast, googleButton, keepFresh, getPaddle, localPrices, installer, twice, imgUrl, when} from "./lib.js?b=120";
import {check, nameOf, isDoor, TYPES, graph, wayOut} from "./route.js?b=120"; import {View3D} from "./view3d.js?b=120"; import {s, picture, COLORS} from "./flat.js?b=120";
const sameReports = (a, b) => JSON.stringify(a) === JSON.stringify(b);
let me = null, place = null, tab = "exits", urls = {}, dUrls = {};
const show = id => { for (const x of ["signin", "setup", "work"]) $(x).hidden = x !== id; $("signOut").hidden = id === "signin"; };
const link = (file, o) => { const u = new URL(file, location.href); for (const [k, v] of Object.entries(o)) u.searchParams.set(k, v); return u.href; };
const put = (el, ...kids) => el.replaceChildren(...kids.flat(Infinity).filter(Boolean)), btn = (text, fn, cls = "mini") => h("button", {cls, type: "button", on: {click: async e => { const b = e.currentTarget; b.disabled = true; try { await fn(); } catch (er) { toast(er.message); } b.disabled = false; }}}, text);
const P = path => `/places/${place.id}${path || ""}`;
installer($("installBtn"), $("installNote"));
const wantsPro = () => location.hash === "#get-pro" && !window.inPlayApp; if (wantsPro()) for (const x of document.querySelectorAll(".proNote")) x.hidden = false;

async function start() {
  if (!store.get("session")) return signIn();
  try { me = await call("GET", "/me"); } catch (e) { if (e.status === 401) return signIn(); $("status").textContent = e.message; setTimeout(start, 6000); return; }
  $("delBox").hidden = me.places.some(p => p.owner);   // an owner deletes the place and account together, in Settings
  $("delBox").replaceChildren(twice("Delete my account", "Tap again to delete it", async () => { await call("DELETE", "/me"); store.set("session", ""); location.href = "./"; }));
  $("status").textContent = ""; if (!me.places.length) return show("setup");
  show("work"); use(me.places.find(p => p.id === store.get("place")) || me.places[0]);
  if (me.alerts?.length) put($("alerts"), h("div", {cls: "card"}, h("h2", {text: "Payments to look at"}), me.alerts.map(a => h("p", {}, a.detail + " ", btn("Done", async () => { await call("DELETE", "/alerts/" + a.id); $("alerts").replaceChildren(); })))));
}
async function signIn() {
  show("signin");
  try {
    await googleButton($("google"), start, e => { $("status").textContent = e.message; });
  } catch (e) { $("status").textContent = e.message; }
}
$("signOut").addEventListener("click", () => { store.set("session", ""); location.reload(); });
$("setup").addEventListener("submit", async ev => { ev.preventDefault(); $("setupErr").textContent = ""; try { await call("POST", "/places", {name: $("placeName").value}); tab = "map"; await start(); } catch (e) { $("setupErr").textContent = e.message; } });

const view = new View3D($("view"), {onTap: id => { view.choose(view.pick === id ? null : id); const p = place.live.points.find(x => x.id === id); $("picked").textContent = view.pick ? told(p) : ""; }});
$("zin").addEventListener("click", () => view.scale(1.25)); $("zout").addEventListener("click", () => view.scale(0.8)); $("noStairs").addEventListener("change", () => { view.stepFree = $("noStairs").checked; view.choose(view.pick); });
const told = p => { if (p.t !== "spot") return `${nameOf(p)} is ${place.closed.includes(p.id) ? "closed" : "open"}.`; const r = wayOut(graph(place.live), place.closed, p.id, {stepFree: view.stepFree}); return `${nameOf(p)}: ` + (r ? r.steps.map(x => x.text).join(". Then: ") + "." : "no open way out."); };

let poll; async function use(p) {
  const other = place?.id !== p.id; place = p; store.set("place", p.id); $("placeTitle").textContent = p.name;
  put($("places"), me.places.length > 1 ? me.places.map(x => btn(x.name, () => use(x), "mini")) : []);
  if (other) { E.map = null; if (!p.live) tab = p.owner ? "map" : "exits"; if (wantsPro() && p.owner) tab = "more"; }
  for (const b of $("tabs").children) { b.hidden = !p.owner && b.dataset.tab !== "exits" && b.dataset.tab !== "codes"; }
  urls = Object.fromEntries(await Promise.all((p.live?.floors || []).map(async f => [f.id, await imgUrl(f.img)]))); go(tab); drawExits();
  if (!poll) poll = keepFresh(async () => { if (!place?.live) return 20; try { const n = await call("GET", P()); $("status").textContent = ""; if (n.v !== place.v || n.published !== place.published || !sameReports(n.reports, place.reports)) { if (n.reports.some(r => r.last > newest)) ding(); Object.assign(place, n, {draft: place.draft, rev: place.rev, changed: place.changed}); drawExits(); } } catch (e) { if (e.status === 401) { signIn(); return 0; } $("status").textContent = e.offline ? "No connection. What you see may be out of date, and you can't close an exit here until it's back." : e.message; } return 10; });
}
function go(t) { tab = t; for (const b of $("tabs").children) b.setAttribute("aria-pressed", String(b.dataset.tab === t)); for (const x of document.querySelectorAll("[data-pane]")) x.hidden = x.dataset.pane !== t; if (t === "map") openEditor(); if (t === "codes") drawCodes(); if (t === "more") drawMore(); if (t === "exits") view.draw(); }
for (const b of $("tabs").children) b.addEventListener("click", () => go(b.dataset.tab));

// ---------- exits: close and open ----------
const took = n => { Object.assign(place, n, {draft: place.draft, rev: place.rev}); drawExits(); };
function drawExits() {
  $("notLive").hidden = !!place.live; $("liveBox").hidden = !place.live; if (!place.live) { $("notLive").textContent = place.owner ? "No map is published yet. Open the Map tab, add your floors and exits, then publish it." : "The owner hasn't published a map yet."; return; }
  const {live, closed} = place, F = id => live.floors.find(f => f.id === id).name; view.set(live, closed, urls); drawReports(live, closed, F);
  $("alarmBox").className = "card" + (place.alarm ? " leave" : ""); put($("alarmBox"), place.alarm ? [h("b", {text: "Visitors are told: leave now"}), h("p", {text: "Everyone with the map open sees it within about 25 seconds. Use your alarm and announcements too." + (place.priv ? " Your private map is open to everyone who scans, until you end this." : "")}), twice("End “Leave now”", "Tap again to end it", async () => took(await call("POST", P("/alarm"), {on: false})), "")]
    : [h("h2", {text: "Tell visitors to leave now"}), h("p", {cls: "muted small", text: "This shows a red message on every open map. It doesn't sound an alarm or call the fire service, so do those first." + (place.priv ? " While it's on, anyone who scans can open your private map, so they can get out." : "")}), twice("Leave now", "Tap again to tell everyone", async () => took(await call("POST", P("/alarm"), {on: true})), "warn")]);
  const stuck = live.points.filter(p => p.t === "spot" && !wayOut(graph(live), closed, p.id));
  $("stuck").hidden = !stuck.length; $("stuck").textContent = stuck.length ? `No open way out from: ${stuck.map(p => `${nameOf(p)} (${F(p.f)})`).join(", ")}. Send staff there, or open an exit.` : "";
  const rows = live.points.filter(p => !["spot", "lift"].includes(p.t) && (p.t !== "path" || p.n || closed.includes(p.id))), rank = {exit: 0, entry: 0, stairs: 1, refuge: 2, path: 3};
  rows.sort((a, b) => closed.includes(b.id) - closed.includes(a.id) || rank[a.t] - rank[b.t] || nameOf(a).localeCompare(nameOf(b), undefined, {numeric: true}));
  put($("points"), rows.map(p => { const shut = closed.includes(p.id), set = c => async () => took(await call("POST", P("/points/" + p.id), {closed: c})); return h("li", {cls: shut ? "shutrow" : ""}, h("span", {}, nameOf(p), h("small", {cls: "muted", text: ` · ${shut ? "closed · " : ""}${F(p.f)}`})), shut ? twice("Open again", "Tap again: it's safe", set(false)) : btn("Close", set(true), "mini warn")); }));
  put($("log"), place.log.map(l => h("li", {}, h("span", {}, l.what, h("br"), h("small", {cls: "muted", text: `${when(l.at)} · ${l.who}`})))));
  $("picked").textContent = "";
}

// Reports from people who scanned. Nothing changes for others until someone here closes it.
let newest = Date.now(); const SAYS = {blocked: "is blocked", locked: "is locked", wrong: "doesn't match the map"};
function ding() { try { const c = new AudioContext(), o = c.createOscillator(), g = c.createGain(); o.frequency.value = 880; g.gain.setValueAtTime(0.15, c.currentTime); g.gain.exponentialRampToValueAtTime(0.001, c.currentTime + 0.5); o.connect(g).connect(c.destination); o.start(); o.stop(c.currentTime + 0.5); } catch { /* sound is a bonus */ } }
function drawReports(live, closed, F) {
  const list = place.reports || []; newest = Math.max(newest, ...list.map(r => r.last)); document.title = (list.length ? `(${list.length}) ` : "") + "Staff · CrowdHawk"; $("reports").hidden = !list.length;
  put($("reportList"), list.map(r => { const p = live.points.find(x => x.id === r.point), done = async () => took(await call("DELETE", P("/reports/" + r.id)));
    return p && h("li", {}, h("span", {}, h("b", {text: nameOf(p)}), " ", SAYS[r.kind], h("br"), h("small", {cls: "muted", text: `${F(p.f)} · reported ${r.n === 1 ? "once" : r.n + " times"}, last ${when(r.last)}`})),
      h("div", {cls: "acts"}, r.kind !== "wrong" && p.t !== "lift" && !closed.includes(p.id) ? btn("Close it", async () => took(await call("POST", P("/points/" + p.id), {closed: true})), "mini warn") : null, twice(r.kind === "wrong" ? "Done" : "It's clear", r.kind === "wrong" ? "Tap again: it's done" : "Tap again: someone checked", done))); }));
}

// ---------- the map editor ----------
const E = {map: null, f: null, tool: "pick", sel: null, join: true, zoom: 1, rev: 0, busy: false, again: false}, uid = () => Array.from(crypto.getRandomValues(new Uint8Array(8)), x => "abcdefghjkmnpqrstuvwxyz23456789"[x % 31]).join("");
const fl = () => E.map.floors.find(f => f.id === E.f);
async function openEditor() {
  if (!place.owner) return; if (!E.map) { const n = await call("GET", P()); Object.assign(place, n); E.map = n.draft; E.rev = n.rev; E.f = E.map.floors[0]?.id; E.sel = null; E.changed = n.changed; }
  for (const f of E.map.floors) if (!(f.id in dUrls)) dUrls[f.id] = await imgUrl(f.img); drawEditor();
}
let st; const touched = () => { E.changed = true; $("saved").textContent = "Saving…"; clearTimeout(st); st = setTimeout(save, 900); drawEditor(); };
async function save() {
  if (E.busy) { E.again = true; return; } E.busy = true; clearTimeout(st);
  try { const r = await call("PUT", P("/draft"), {map: E.map, rev: E.rev}); E.rev = r.rev; E.changed = r.changed; $("saved").textContent = "Saved. Visitors still see the published map."; E.bad = ""; } catch (e) { $("saved").textContent = e.message; E.bad = e.message; if (e.offline) st = setTimeout(save, 5000); }
  E.busy = false; if (E.again) { E.again = false; await save(); } drawProblems();
}
addEventListener("beforeunload", e => { if ($("saved").textContent === "Saving…") e.preventDefault(); });
async function shrink(file) {
  let im; try { im = await createImageBitmap(file); } catch { throw new Error("This file couldn't be read. Use a JPG or PNG picture. For a PDF, take a screenshot of the page."); }
  const k = Math.min(1, 1800 / Math.max(im.width, im.height)), c = h("canvas", {width: Math.round(im.width * k), height: Math.round(im.height * k)}), x = c.getContext("2d"); x.fillStyle = "#fff"; x.fillRect(0, 0, c.width, c.height); x.drawImage(im, 0, 0, c.width, c.height);
  for (const quality of [0.85, 0.7, 0.55, 0.4]) { const d = c.toDataURL("image/jpeg", quality); if (d.length < 880000) return {d, ratio: c.height / c.width}; } throw new Error("This picture is too detailed. Use a simpler one.");
}
$("floorFile").addEventListener("change", async () => {
  const file = $("floorFile").files[0]; $("floorFile").value = ""; if (!file) return; $("saved").textContent = "Adding the picture…";
  try { const {d, ratio} = await shrink(file), {id} = await call("POST", P("/images"), {data: d}); let f = E.swap && fl(); if (!f) { f = {id: uid(), name: E.map.floors.length ? `Floor ${E.map.floors.length}` : "Ground floor", h: ratio, m: 60, img: ""}; E.map.floors.push(f); } f.img = id; if (!E.map.points.some(p => p.f === f.id)) f.h = ratio; dUrls[f.id] = await imgUrl(id); E.f = f.id; E.sel = null; E.swap = false; touched(); } catch (e) { $("saved").textContent = ""; toast(e.message); }
});
// ---------- a floor plan from Apple's indoor map format ----------
$("imdfFile").addEventListener("change", async () => {
  const file = $("imdfFile").files[0]; $("imdfFile").value = ""; if (!file) return; const box = $("imdfBox"), msg = t => { box.hidden = false; put(box, h("p", {text: t}), btn("Close", () => { box.hidden = true; })); }; msg("Reading the file…");
  try {
    const {unzip, buildings, readImdf, paint} = await import("./imdf.js?b=120"), files = await unzip(await file.arrayBuffer()), list = buildings(files); let pick = list[0]?.id || "", got; const max = place.limits.floors;
    const show = () => {
      let text, ok = false; try { got = readImdf(files, pick, uid); const n = t => got.points.filter(p => t.includes(p.t)).length, many = (k, w) => `${k} ${w}${k === 1 ? "" : "s"}`; ok = got.floors.length <= max; text = ok ? `Found ${many(got.floors.length, "floor")}, ${many(n(["exit", "entry"]), "door")} to the outside, ${many(new Set(got.points.filter(p => p.t === "stairs").map(p => p.n)).size, "staircase")} and ${many(n(["refuge"]), "safe waiting place")}.` : `This building has ${got.floors.length} floors. You can have up to ${max}.`; } catch (e) { text = e.message; }
      const old = E.map.floors.length, add = async () => {
        for (const f of got.floors) { const c = h("canvas"); paint(c, f, got.draw[f.id]); const {id} = await call("POST", P("/images"), {data: c.toDataURL("image/jpeg", 0.85)}); f.img = id; dUrls[f.id] = await imgUrl(id); }
        E.map = {floors: got.floors, points: got.points, paths: []}; E.f = got.floors[0].id; E.sel = null; box.hidden = true; touched(); toast("Added. Now draw the corridors, and mark the QR code spots.");
      };
      put(box, h("h2", {text: "Floor plan from an IMDF file"}), list.length > 1 ? [h("label", {for: "bldg"}, "Which building?"), h("select", {id: "bldg", on: {change: e => { pick = e.target.value; show(); }}}, list.map(b => h("option", {value: b.id, selected: b.id === pick}, `${b.name} (${b.floors === 1 ? "1 floor" : b.floors + " floors"})`)))] : null, h("p", {cls: "gap", text}),
        ok ? [h("p", {cls: "muted small", text: "Room names aren't brought in. Check every door: this only knows what the file says. You draw the corridors yourself, and your fire safety officer still checks the map." + (old ? ` This replaces the ${old === 1 ? "floor" : old + " floors"} in your draft. The published map doesn't change.` : "")}), h("div", {cls: "row"}, old ? twice("Replace my draft", "Tap again to replace it", add, "main") : btn("Add these floors", add, "main"), btn("Cancel", () => { box.hidden = true; }, ""))] : btn("Close", () => { box.hidden = true; }));
    }; show(); box.hidden = false;
  } catch (e) { msg(e.message); }
});
const HELP = {pick: "Tap a point to rename, move or delete it. Drag a point to move it.", exit: "Tap where each way out is. Give it the name people see on the door.", entry: "Tap each entrance that people can also leave by.", stairs: "Tap the stairs, and use the same name on every floor. Not lifts or escalators.", refuge: "Tap where someone who can't use stairs should wait for help.", spot: "Tap where you will stick a QR code.", path: "Tap along the corridor, in the order you'd walk. Each point joins the last one.", lift: "Tap the lifts. CrowdHawk never sends anyone to a lift.", join: "Tap two points to join them, or to separate them."};
function drawEditor() {
  const m = E.map, f = fl(); put($("floors"), m.floors.map(x => h("button", {cls: "mini", type: "button", "aria-pressed": String(x.id === E.f), on: {click: () => { E.f = x.id; E.sel = null; drawEditor(); }}}, x.name)), btn("Add a floor", () => { E.swap = false; $("floorFile").click(); }), btn("Import IMDF", () => $("imdfFile").click()));
  $("noFloor").hidden = !!f; $("editBox").hidden = !f; drawProblems(); if (!f) return;
  put($("tools"), [["pick", "Select"], ["exit", "Exit"], ["entry", "Entrance"], ["stairs", "Stairs"], ["path", "Corridor"], ["spot", "QR code spot"], ["refuge", "Safe waiting place"], ["lift", "Lift"], ["join", "Join"]].map(([t, n]) => { const i = COLORS[t] && h("i"); if (i) i.style.background = COLORS[t]; return h("button", {type: "button", "aria-pressed": String(E.tool === t), on: {click: () => { E.tool = t; if (t === "join") E.sel = null; drawEditor(); }}}, i, n); }));
  $("help").textContent = HELP[E.tool]; const W = 1000, svg = s("svg", {viewBox: `0 0 ${W} ${f.h * W}`, role: "application", "aria-label": `Map editor, ${f.name}`}, picture(f, dUrls[f.id])); svg.style.width = E.zoom * 100 + "%";
  const pts = m.points.filter(p => p.f === f.id), by = new Map(pts.map(p => [p.id, p])), lines = new Map();
  for (const e of m.paths) if (by.has(e[0])) { const [a, b] = e.map(i => by.get(i)), l = s("line", {x1: a.x * W, y1: a.y * W, x2: b.x * W, y2: b.y * W, stroke: "#0a8f4d", "stroke-width": 5, "stroke-opacity": 0.55, "stroke-linecap": "round"}); svg.append(l); lines.set(e, l); }
  const pos = e => { const r = svg.getBoundingClientRect(); return [Math.min(1, Math.max(0, (e.clientX - r.left) / r.width)), Math.min(f.h, Math.max(0, (e.clientY - r.top) / r.width))]; }, k = 1 / Math.max(0.5, Math.min(1.6, E.zoom * ($("edit").clientWidth || 700) / 700));
  for (const p of pts) {
    const g = s("g", {transform: `translate(${p.x * W} ${p.y * W})`, tabindex: 0, role: "button", "aria-label": `${TYPES[p.t]} ${p.n}`}), r = (p.t === "path" ? 8 : 13) * k; g.append(s("circle", {r: 24 * k, fill: "transparent"}), s("circle", {r, fill: COLORS[p.t], stroke: E.sel === p.id ? "#c2410c" : "#fff", "stroke-width": (E.sel === p.id ? 6 : 3) * k})); g.style.cursor = "pointer";
    if (p.n) { const t = s("text", {y: 32 * k, "text-anchor": p.x < 0.05 ? "start" : p.x > 0.95 ? "end" : "middle", "font-size": 18 * k, "font-weight": 700, fill: COLORS[p.t], stroke: "#fff", "stroke-width": 5 * k, "paint-order": "stroke", "font-family": "system-ui,sans-serif"}); t.textContent = p.n; g.append(t); }
    let from = null, moved = false; g.addEventListener("pointerdown", e => { if (E.tool === "join") return; e.preventDefault(); g.setPointerCapture(e.pointerId); from = [e.clientX, e.clientY]; });
    g.addEventListener("pointermove", e => { if (!from || (!moved && Math.hypot(e.clientX - from[0], e.clientY - from[1]) < 6)) return; moved = true; [p.x, p.y] = pos(e); g.setAttribute("transform", `translate(${p.x * W} ${p.y * W})`); for (const [ed, l] of lines) { if (ed[0] === p.id) { l.setAttribute("x1", p.x * W); l.setAttribute("y1", p.y * W); } if (ed[1] === p.id) { l.setAttribute("x2", p.x * W); l.setAttribute("y2", p.y * W); } } });
    const act = () => { if (moved) { from = null; moved = false; touched(); return; } from = null; if (E.sel && E.sel !== p.id && (E.tool === "join" || (E.tool !== "pick" && E.join)) && by.has(E.sel)) { const i = m.paths.findIndex(x => x.includes(E.sel) && x.includes(p.id)); if (i < 0) m.paths.push([E.sel, p.id]); else if (E.tool === "join") m.paths.splice(i, 1); E.sel = E.tool === "join" ? null : p.id; touched(); } else { E.sel = E.sel === p.id && E.tool === "join" ? null : p.id; drawEditor(); } };
    g.addEventListener("click", e => { e.stopPropagation(); act(); }); g.addEventListener("keydown", e => { if (e.key === "Enter" || e.key === " ") { e.preventDefault(); act(); } }); svg.append(g);
  }
  svg.addEventListener("click", e => {
    if (E.tool === "pick" || E.tool === "join") { if (E.sel) { E.sel = null; drawEditor(); } return; }
    const [x, y] = pos(e), n = m.points.filter(p => p.t === E.tool).length + 1, names = {exit: "Exit " + n, entry: "Entrance " + n, stairs: "Stairs " + String.fromCharCode(64 + Math.min(26, pts.filter(p => p.t === "stairs").length + 1)), refuge: "Safe place " + n, spot: "Spot " + n, lift: "Lift"}, p = {id: uid(), f: f.id, x, y, t: E.tool, n: names[E.tool] || ""};
    m.points.push(p); if (E.join && E.sel && by.has(E.sel)) m.paths.push([E.sel, p.id]); E.sel = p.id; touched();
  });
  const top = $("edit").scrollTop, left = $("edit").scrollLeft; put($("edit"), svg); $("edit").scrollTo(left, top);
  const p = E.sel && by.get(E.sel), field = (label, value, set, extra = {}) => { const id = "f" + uid(); return [h("label", {for: id}, label), h("input", {id, value, maxlength: 40, ...extra, on: {change: e => { set(e.target.value); touched(); }}})]; };
  put($("point"), p ? [h("h2", {text: TYPES[p.t] + (p.n ? ": " + p.n : "")}), field(p.t === "path" ? "Name (only if staff may need to close it)" : "Name", p.n, v => { p.n = v.trim(); }),
    p.t === "exit" || p.t === "entry" ? h("label", {cls: "check"}, h("input", {type: "checkbox", checked: !!p.s, on: {change: e => { p.s = e.target.checked ? 1 : 0; touched(); }}}), "There are steps at this door") : null, isDoor(p) ? doorPlace(p) : null, h("p", {cls: "gap"}, btn("Delete this point", () => { m.points = m.points.filter(x => x !== p); m.paths = m.paths.filter(x => !x.includes(p.id)); E.sel = null; touched(); }, "mini warn"))] : [h("h2", {text: f.name}), field("Name of this floor", f.name, v => { f.name = v.trim() || "Floor"; }), field("Width of the picture in metres (a guess is fine)", f.m, v => { f.m = Number(v) || 60; }, {type: "number", min: 5, max: 2000}),
    h("p", {cls: "muted small", text: "List floors from the lowest up. It decides what counts as up and down."}), h("div", {cls: "row"}, btn("Move lower", () => { const i = m.floors.indexOf(f); if (i) { m.floors.splice(i, 1); m.floors.splice(i - 1, 0, f); touched(); } }), btn("Move higher", () => { const i = m.floors.indexOf(f); if (i < m.floors.length - 1) { m.floors.splice(i, 1); m.floors.splice(i + 1, 0, f); touched(); } }), btn("Change the picture", () => { E.swap = true; $("floorFile").click(); }), twice("Delete floor", "Tap again to delete it", () => { const gone = new Set(m.points.filter(x => x.f === f.id).map(x => x.id)); m.floors = m.floors.filter(x => x !== f); m.points = m.points.filter(x => !gone.has(x.id)); m.paths = m.paths.filter(x => !gone.has(x[0])); E.f = m.floors[0]?.id; E.sel = null; touched(); }, "mini warn"))]);
}
// Where a door is outside, so visitors get directions to the right one.
function doorPlace(p) {
  const id = "f" + uid(), set = g => { if (g) p.g = g; else delete p.g; touched(); };
  return [h("label", {for: id}, "Position outside ", h("span", {text: "(optional, for directions to this door)"})), h("input", {id, value: p.g ? p.g.join(", ") : "", placeholder: "17.44010, 78.38020", inputmode: "text", on: {change: e => { const t = e.target.value.trim(), g = t.split(/[\s,]+/).map(Number); if (!t) return set(null); if (g.length !== 2 || !g.every(Number.isFinite) || Math.abs(g[0]) > 90 || Math.abs(g[1]) > 180) { toast("Type two numbers, such as 17.44010, 78.38020."); return; } set(g); }}}),
    h("p", {cls: "small gap"}, btn("Use where I'm standing", () => new Promise((ok, no) => navigator.geolocation ? navigator.geolocation.getCurrentPosition(r => { if (r.coords.accuracy > 60) no(new Error("The position isn't exact enough here. Step outside the door and try again.")); else { set([+r.coords.latitude.toFixed(6), +r.coords.longitude.toFixed(6)]); ok(); } }, () => no(new Error("Your device didn't share its position. Allow it, or type the numbers.")), {enableHighAccuracy: true, timeout: 15000}) : no(new Error("This device can't give its position. Type the numbers.")))))];
}
$("chain").addEventListener("change", () => { E.join = $("chain").checked; }); $("ein").addEventListener("click", () => { E.zoom = Math.min(4, E.zoom * 1.4); drawEditor(); }); $("eout").addEventListener("click", () => { E.zoom = Math.max(1, E.zoom / 1.4); drawEditor(); });
function drawProblems() {
  if (!E.map) return; const list = check(E.map), stops = list.filter(x => x.level === "stop").length; $("probBox").hidden = !E.map.floors.length;
  put($("probs"), list.length ? list.slice(0, 40).map(x => h("li", {cls: x.level === "look" ? "look" : "", text: x.text})) : h("p", {text: "Every QR code spot has a way out, and another if one is blocked."}));
  $("pubBtn").disabled = !!stops || !!E.bad; $("pubNote").textContent = E.bad ? E.bad : stops ? `Fix ${stops === 1 ? "the item" : `the ${stops} items`} marked ✕ first.` : !E.changed && place.published ? `Published ${when(place.published)}, checked by ${place.approver}. Nothing has changed since.` : "";
}
$("pubForm").addEventListener("submit", async ev => { ev.preventDefault(); $("pubErr").textContent = ""; try { if (st) await save(); const n = await call("POST", P("/publish"), {rev: E.rev, approver: $("approver").value, checked: $("okd").checked}); Object.assign(place, n); E.changed = false; $("okd").checked = false; toast("Published. Visitors see this map now."); await use(place); drawProblems(); } catch (e) { $("pubErr").textContent = e.message; } });

// ---------- QR codes ----------
function qrSvg(text) { const q = qrcode(0, "Q"); q.addData(text); q.make(); const n = q.getModuleCount(); let d = ""; for (let r = 0; r < n; r++) for (let c = 0; c < n; c++) if (q.isDark(r, c)) d += `M${c + 4} ${r + 4}h1v1h-1z`; return s("svg", {viewBox: `0 0 ${n + 8} ${n + 8}`, role: "img", "aria-label": "QR code"}, s("rect", {width: "100%", height: "100%", fill: "#fff"}), s("path", {d, fill: "#000"})); }
function drawCodes() {
  const spots = place.live?.points.filter(p => p.t === "spot") || [], F = id => place.live.floors.find(f => f.id === id).name, url = p => link("go.html", {p: place.code, s: p.id});
  put($("codes"), spots.length ? spots.map(p => h("li", {}, h("span", {}, nameOf(p), h("small", {cls: "muted", text: " · " + F(p.f)})), h("div", {cls: "acts"}, h("a", {cls: "btn mini", href: url(p), target: "_blank", rel: "noopener"}, "See it"), btn("Print", () => print1([p]))))) : h("li", {cls: "muted", text: "Publish a map with QR code spots first."})); $("visitLink").hidden = !place.live; $("copyVisit").onclick = async () => { try { await navigator.clipboard.writeText(link("go.html", {p: place.code})); toast("Copied."); } catch { toast(link("go.html", {p: place.code})); } };
  $("visitText").textContent = place.live?.points.some(p => p.g) ? "It has directions to your doors in Google Maps and Apple Maps, and people can look at the ways out early." : "People can look at the ways out early. To add directions to a door, open the Map tab, tap the door and set its position."; $("printAll").disabled = !spots.length; $("printAll").onclick = () => print1(spots);
  const print1 = list => { put($("poster"), list.map(p => h("div", {cls: "sheet"}, h("p", {cls: "p1", text: `${place.name} · ${nameOf(p)}, ${F(p.f)}`}), h("p", {cls: "p2", text: "Know your way out"}), h("div", {cls: "pq"}, qrSvg(url(p))), h("p", {cls: "p3", text: "Scan with your phone camera. Look now, before you need it."}), h("p", {cls: "p4", text: "In a fire: follow the green exit signs and staff. Don't use the lifts."})))); window.print(); };
}

// ---------- people, API, Pro, settings ----------
const ask = (label, value, max, save, b = "Save", type = "text") => { const i = h("input", {maxlength: max, value, type, "aria-label": label, placeholder: label}); return h("form", {cls: "row", on: {submit: async e => { e.preventDefault(); try { await save(i.value); } catch (er) { toast(er.message); } }}}, h("div", {cls: "grow"}, i), h("button", {}, b)); };
const got = n => { Object.assign(place, n, {draft: place.draft, rev: place.rev}); drawMore(); };
async function drawMore(newKey) {
  if (!place.owner) return; const p = place, L = p.limits;
  put($("people"), h("h2", {text: "People who can close exits"}), h("p", {cls: "muted small", text: `Add their Google email. They sign in on this page and can close exits, but not change the map. Up to ${L.staff} people, with you.`}), h("ul", {cls: "list"}, p.staff.map(e => h("li", {}, h("span", {text: e}), twice("Remove", "Tap again to remove", async () => got(await call("DELETE", P("/staff"), {email: e})))))), ask("Their email", "", 120, async v => got(await call("POST", P("/staff"), {email: v})), "Add", "email"));
  drawAccess();
  put($("api"), h("h2", {text: "Connect your own systems (API)"}), h("p", {cls: "muted small"}, "A fire panel, door sensor or building system can close an exit here by itself. ", h("a", {href: "api.html"}, "How to connect")), newKey ? h("div", {cls: "secret"}, h("p", {}, h("b", {text: "Your new key, shown only once"})), h("code", {text: newKey}), btn("Copy", async () => { await navigator.clipboard.writeText(newKey); toast("Copied."); })) : null,
    p.pro ? [h("ul", {cls: "list"}, p.keys.map(k => h("li", {}, h("span", {}, k.name, h("small", {cls: "muted", text: ` · ends in ${k.tail}`})), twice("Cancel", "Tap again to cancel it", async () => got(await call("DELETE", P("/keys/" + k.id))))))), ask("Name of the system", "", 40, async v => { const n = await call("POST", P("/keys"), {name: v}); Object.assign(place, n, {draft: place.draft, rev: place.rev}); drawMore(n.key); }, "Make a key")] : h("p", {text: "This is part of CrowdHawk Pro."}));
  put($("set"), h("h2", {text: "Settings"}), h("p", {cls: "muted small", text: "Name of your place"}), ask("Name of your place", p.name, 60, async v => { got(await call("PATCH", P(), {name: v})); $("placeTitle").textContent = place.name; toast("Saved."); }), h("p", {cls: "small", style: "margin-top:16px"}, twice("Delete my account and this place", "Tap again to delete everything", async () => { await call("DELETE", "/me"); store.set("session", ""); location.href = "./"; }, "text")), h("p", {cls: "muted small", text: "Take down the QR codes first. They stop working at once."}));
  const box = $("pro"); if (p.pro) { put(box, h("h2", {text: "CrowdHawk Pro is on"}), h("p", {text: `Until ${when(p.proUntil)}. ${window.inPlayApp ? "" : "To cancel, use the link in Paddle's email. "}Your published map and closing exits keep working even if Pro ends.`})); return; }
  if (window.inPlayApp) { box.hidden = true; return; }   // nothing is sold inside the Google Play app
  let pl; try { pl = await call("GET", "/plans"); } catch { return; } const price = pl.on ? await localPrices(pl) : {month: pl.currency === "INR" ? "₹928" : "$9.99", year: pl.currency === "INR" ? "₹9,194" : "$99"};
  const buy = kind => async () => { const c = await call("POST", P("/checkout"), {plan: kind}), pad = await getPaddle(async () => { toast("Thank you. Pro starts in a moment."); for (let i = 0; i < 12; i++) { await new Promise(r => setTimeout(r, 2500)); const n = await call("GET", P()); if (n.pro) { got(n); return; } } }); pad.Checkout.open({items: [{priceId: c.priceId, quantity: 1}], customData: c.customData, customer: {email: me.email}}); };
  put(box, h("h2", {text: "CrowdHawk Pro"}), h("p", {text: `${pl.pro.floors} floors, ${pl.pro.spots} QR code spots, ${pl.pro.staff} people and the API. Now you have ${L.floors} floors, ${L.spots} spots and ${L.staff} people.`}), pl.on ? h("div", {cls: "row"}, btn(`${price.month} a month + tax`, buy("month"), "main"), btn(`${price.year} a year + tax`, buy("year"), "")) : h("p", {cls: "muted", text: `Goes on sale soon: ${price.month} a month or ${price.year} a year, plus tax.`}));
}
// Who may open the map: everyone with the code, or only the people who work there.
async function drawAccess(bad = []) {
  const p = place, box = $("access"), save = async b => { got(await call("POST", P("/access"), b)); toast("Saved."); }, dom = value => h("input", {id: "domain", value, maxlength: 120, placeholder: "example.com", autocapitalize: "none", spellcheck: "false"}), help = "Works if your company uses Google Workspace. Everyone with a company account can open the map, and people who leave lose it within 7 days. If not, leave it empty and add people one by one.", head = h("h2", {text: "Who can open the map"});
  if (!p.priv) {
    if (!p.pro) return put(box, head, h("p", {text: "Anyone with a QR code or link from your place. Keeping the map private, for the people who work there, is part of CrowdHawk Pro."}));
    const d = dom(p.domain), ok = h("input", {type: "checkbox"}); return put(box, head, h("p", {text: "Anyone with a QR code or link from your place. For an office, a campus or a lab, you can keep it to the people who work there. They sign in with Google."}), h("label", {for: "domain"}, "Your company's domain ", h("span", {text: "(optional)"})), d, h("p", {cls: "muted small gap", text: help}),
      h("label", {cls: "check"}, ok, "I'm allowed to map this building, and it isn't a military or security site"), h("p", {cls: "muted small", text: "Visitors without an account won't see their way out on a normal day, so your signs and staff must be enough for them. If you turn on Leave now, the map opens for everyone who scans."}), btn("Make the map private", () => save({priv: true, domain: d.value, allowed: ok.checked}), "main"));
  }
  put(box, head, h("p", {text: "Loading…"})); let m; try { m = await call("GET", P("/members")); } catch (e) { return put(box, head, h("p", {text: e.message})); } if (place !== p) return;
  const d = dom(p.domain), who = h("textarea", {rows: 3, id: "emails", placeholder: "asha@example.com, ravi@example.com", autocapitalize: "none", spellcheck: "false"});
  put(box, head, h("p", {}, h("b", {text: "Private. "}), "Only you, your staff and the people below can open it. If you turn on Leave now, it opens for everyone who scans, until you end it."), h("label", {for: "domain"}, "Your company's domain ", h("span", {text: "(optional)"})), d, h("p", {cls: "muted small gap", text: help}), btn("Save the domain", () => save({priv: true, domain: d.value})),
    h("label", {for: "emails"}, "Add people by email"), who, h("p", {cls: "gap"}, btn("Add them", async () => { const r = await call("POST", P("/members"), {emails: who.value}); toast(r.bad.length ? "Some weren't added." : "Added."); drawAccess(r.bad); })), bad.length ? h("p", {cls: "err", text: "Not an email address: " + bad.join(", ")}) : null,
    m.members.length ? h("details", {}, h("summary", {text: m.members.length === 1 ? "1 person added" : m.members.length + " people added"}), h("ul", {cls: "list"}, m.members.map(e => h("li", {}, h("span", {text: e}), twice("Remove", "Tap again to remove", async () => { await call("DELETE", P("/members"), {email: e}); drawAccess(); }))))) : null, h("p", {cls: "gap"}, twice("Open it to everyone", "Tap again: anyone can see it", () => save({priv: false}))));
}
start();
