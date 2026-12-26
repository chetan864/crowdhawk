// A flat map of one floor, for visitors and for the map editor. Built as SVG with textContent only.
const NS = "http://www.w3.org/2000/svg";
export const COLORS = {exit: "#0a8f4d", entry: "#0a8f4d", stairs: "#8a5a00", lift: "#7d8782", refuge: "#1f5fc4", spot: "#5b3fb0", path: "#4d6357"};
export function s(tag, attrs = {}, ...kids) { const el = document.createElementNS(NS, tag); for (const [k, v] of Object.entries(attrs)) if (v != null) el.setAttribute(k, v); for (const k of kids.flat()) if (k != null) el.append(k); return el; }
const W = 1000, xy = p => [p.x * W, p.y * W];
export const picture = (f, url) => [s("rect", {x: 0, y: 0, width: W, height: f.h * W, fill: "#fff"}), url ? s("image", {href: url, x: 0, y: 0, width: W, height: f.h * W, preserveAspectRatio: "none", crossorigin: /^https:/.test(url) ? "anonymous" : null}) : null];

// The part of the way out that lies on one floor: where you are, the line to follow, and where it ends.
export function flatRoute(map, f, ids, url, {first, last, kind, closed = []}) {
  const P = new Map(map.points.map(p => [p.id, p])), pts = ids.map(i => P.get(i)), xs = pts.map(p => xy(p)[0]), ys = pts.map(p => xy(p)[1]), H = f.h * W, pad = 130;
  let x0 = Math.min(...xs) - pad, x1 = Math.max(...xs) + pad, y0 = Math.min(...ys) - pad, y1 = Math.max(...ys) + pad;
  const wide = Math.max(x1 - x0, (y1 - y0) * 1.1, 420), tall = Math.max(y1 - y0, wide * 0.62); x0 = (x0 + x1) / 2 - wide / 2; y0 = (y0 + y1) / 2 - tall / 2;
  x0 = Math.max(0, Math.min(x0, W - wide)); y0 = Math.max(0, Math.min(y0, H - tall)); const vw = Math.min(wide, W), vh = Math.min(tall, H), u = vw / 420;
  const g = s("svg", {viewBox: `${x0} ${y0} ${vw} ${vh}`, role: "img", "aria-label": `Map of ${f.name}. The steps above say the same in words.`}, picture(f, url));
  const d = pts.map((p, i) => (i ? "L" : "M") + xy(p).join(" ")).join("");
  g.append(s("path", {d, fill: "none", stroke: "#fff", "stroke-width": 15 * u, "stroke-linecap": "round", "stroke-linejoin": "round"}), s("path", {d, fill: "none", stroke: COLORS.exit, "stroke-width": 9 * u, "stroke-linecap": "round", "stroke-linejoin": "round"}));
  for (let i = 1; i < pts.length; i++) { const [ax, ay] = xy(pts[i - 1]), [bx, by] = xy(pts[i]), len = Math.hypot(bx - ax, by - ay), ang = Math.atan2(by - ay, bx - ax) * 180 / Math.PI; for (let k = 34 * u; k < len - 14 * u; k += 46 * u) g.append(s("path", {d: "M-4 -4L3 0L-4 4", transform: `translate(${ax + (bx - ax) * k / len} ${ay + (by - ay) * k / len}) rotate(${ang}) scale(${u})`, fill: "none", stroke: "#fff", "stroke-width": 2.4, "stroke-linecap": "round", "stroke-linejoin": "round"})); }
  const tag = (p, text, col, r) => { const [a, b] = xy(p), size = 15 * u, t = s("text", {x: a, y: b + (b - y0 > vh - 50 * u ? -22 : 32) * u, "font-size": size, "font-weight": 700, "text-anchor": a - x0 < 70 * u ? "start" : x0 + vw - a < 70 * u ? "end" : "middle", fill: col, stroke: "#fff", "stroke-width": 5 * u, "paint-order": "stroke", "stroke-linejoin": "round", "font-family": "system-ui,sans-serif"}); t.textContent = text; g.append(s("circle", {cx: a, cy: b, r: r * u, fill: col, stroke: "#fff", "stroke-width": 3 * u}), t); };
  for (const p of map.points) if (p.f === f.id && closed.includes(p.id)) { const [a, b] = xy(p); g.append(s("circle", {cx: a, cy: b, r: 11 * u, fill: "#a92318", stroke: "#fff", "stroke-width": 2.5 * u}), s("path", {d: "M-4 -4L4 4M4 -4L-4 4", transform: `translate(${a} ${b}) scale(${u})`, stroke: "#fff", "stroke-width": 3, "stroke-linecap": "round"})); }
  const end = pts[pts.length - 1]; if (pts.length > 1 || !first) tag(end, last ? (end.n || (kind === "refuge" ? "Wait here" : "Exit")) : end.n || "Stairs", last ? (kind === "refuge" ? COLORS.refuge : COLORS.exit) : COLORS.stairs, 13);
  if (first) tag(pts[0], "You are here", "#c2410c", 12); else if (pts.length > 1) tag(pts[0], pts[0].n || "Stairs", COLORS.stairs, 10);
  return g;
}
