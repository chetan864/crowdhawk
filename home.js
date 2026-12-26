import {$, h, call, localPrices, installer, toast} from "./lib.js?b=120";
import {SAMPLE, PLANS} from "./sample.js?b=120"; import {View3D} from "./view3d.js?b=120"; import {graph, wayOut, nameOf} from "./route.js?b=120";
installer($("installBtn"), $("installNote"));
// Try it: close an exit in the made-up mall and watch everyone's way out change.
let closed = [], from = "foo2"; const g = graph(SAMPLE), F = id => SAMPLE.floors.find(f => f.id === id).name, view = new View3D($("view"), {onTap: id => { const p = g.P.get(id); if (p.t === "spot") { from = id; draw(); } else if (["exit", "entry", "stairs"].includes(p.t)) flip(id); }});
const flip = id => { closed = closed.includes(id) ? closed.filter(x => x !== id) : [...closed, id]; draw(); };
function draw() {
  view.pick = from; view.set(SAMPLE, closed, PLANS); const r = wayOut(g, closed, from);
  $("from").replaceChildren(...SAMPLE.points.filter(p => p.t === "spot").map(p => h("option", {value: p.id, selected: p.id === from}, `${p.n}, ${F(p.f)}`)));
  $("say").replaceChildren(...(r ? r.steps.map(x => h("li", {text: x.text})) : [h("li", {text: "No open way out. Stay with staff."})]));
  $("shut").replaceChildren(...SAMPLE.points.filter(p => ["exit", "entry"].includes(p.t) || (p.t === "stairs" && p.f === "gr00")).map(p => h("button", {cls: "mini", type: "button", "aria-pressed": String(closed.includes(p.id)), on: {click: () => flip(p.id)}}, (closed.includes(p.id) ? "✕ " : "") + nameOf(p))));
}
$("from").addEventListener("change", () => { from = $("from").value; draw(); }); $("zin").addEventListener("click", () => view.scale(1.25)); $("zout").addEventListener("click", () => view.scale(0.8)); draw();
if (!window.inPlayApp) try { const pl = await call("GET", "/plans"); if (pl.on) { const p = await localPrices(pl); $("pm").textContent = p.month; $("py").textContent = p.year; $("soon").hidden = true; } } catch { /* the page's own prices stay */ }
