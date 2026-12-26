// The building in 3D: floors stacked with a gap, exits, stairs and the open ways out. Drawn on a plain canvas with no
// library, so it is small and works on an old phone or an office computer. Drag to turn, pinch or use + and - to zoom.
import {graph, wayOut, stairLinks, nameOf} from "./route.js";
const DEG = Math.PI / 180, clamp = (v, a, b) => Math.min(b, Math.max(a, v));
export class View3D {
  constructor(canvas, {onTap = () => {}, yaw = -28, pitch = 34} = {}) {
    Object.assign(this, {c: canvas, x: canvas.getContext("2d"), onTap, yaw, pitch, zoom: 1, images: new Map(), closed: new Set(), map: null, pick: null, stepFree: false, hits: [], still: matchMedia("(prefers-reduced-motion:reduce)").matches});
    const touch = new Map(); let moved = 0, gap = 0;
    canvas.addEventListener("pointerdown", e => { canvas.setPointerCapture(e.pointerId); touch.set(e.pointerId, [e.clientX, e.clientY]); moved = 0; });
    canvas.addEventListener("pointermove", e => {
      const was = touch.get(e.pointerId); if (!was) return; const dx = e.clientX - was[0], dy = e.clientY - was[1]; touch.set(e.pointerId, [e.clientX, e.clientY]); moved += Math.abs(dx) + Math.abs(dy);
      if (touch.size === 2) { const [a, b] = [...touch.values()], d = Math.hypot(a[0] - b[0], a[1] - b[1]); if (gap) this.zoom = clamp(this.zoom * d / gap, 0.6, 4); gap = d; }
      else { this.yaw += dx * 0.4; this.pitch = clamp(this.pitch + dy * 0.25, 12, 88); }
      this.draw();
    });
    const up = e => { if (touch.delete(e.pointerId) && moved < 8 && e.type === "pointerup") { const r = canvas.getBoundingClientRect(), hit = this.at(e.clientX - r.left, e.clientY - r.top); if (hit) this.onTap(hit); } gap = 0; };
    canvas.addEventListener("pointerup", up); canvas.addEventListener("pointercancel", up);
    canvas.addEventListener("wheel", e => { if (!e.ctrlKey) return; e.preventDefault(); this.scale(e.deltaY < 0 ? 1.1 : 0.9); }, {passive: false});
    new ResizeObserver(() => this.draw()).observe(canvas); matchMedia("(prefers-color-scheme:dark)").addEventListener("change", () => this.draw());
    if (!this.still) { const tick = t => { if (canvas.isConnected && !document.hidden && this.map && canvas.getBoundingClientRect().top < innerHeight && t - (this.last || 0) > 50) { this.last = t; this.draw(t); } requestAnimationFrame(tick); }; requestAnimationFrame(tick); }
  }
  scale(k) { this.zoom = clamp(this.zoom * k, 0.6, 4); this.draw(); }
  // urls: floor id -> picture address
  set(map, closed, urls = {}) {
    this.map = map; this.closed = new Set(closed); this.g = graph(map);
    for (const f of map.floors) { const u = urls[f.id]; if (u && this.images.get(f.id)?.src0 !== u) { const i = new Image(); i.src0 = u; i.onload = () => this.draw(); i.src = u; this.images.set(f.id, i); } }
    // Every QR spot's way out, so staff see at a glance where people will be sent.
    this.flow = new Map(); this.stuck = new Set(); const add = ids => { for (let i = 1; i < ids.length; i++) this.flow.set(ids[i - 1] + ">" + ids[i], [ids[i - 1], ids[i]]); };
    for (const p of map.points) if (p.t === "spot" && (!this.pick || this.pick === p.id)) { const r = wayOut(this.g, this.closed, p.id, {stepFree: this.stepFree}); if (r) add(r.ids); else this.stuck.add(p.id); }
    this.draw();
  }
  choose(id) { this.pick = id; if (this.map) this.set(this.map, this.closed); }
  at(x, y) { let best = null, d = 26; for (const h of this.hits) { const k = Math.hypot(h.x - x, h.y - y); if (k < d) { d = k; best = h.id; } } return best; }
  draw(t = this.last || 0) {
    const {c, x, map} = this, W = c.clientWidth, H = c.clientHeight; if (!W || !map) return;
    const dpr = Math.min(2, devicePixelRatio || 1); if (c.width !== Math.round(W * dpr) || c.height !== Math.round(H * dpr)) { c.width = Math.round(W * dpr); c.height = Math.round(H * dpr); }
    const css = getComputedStyle(document.documentElement), dark = matchMedia("(prefers-color-scheme:dark)").matches;
    if (this.dark !== dark || !this.col) { this.dark = dark; const probe = document.createElement("i"); probe.hidden = true; document.body.append(probe); this.col = Object.fromEntries(["way", "bad", "stairs", "safe", "spot", "ink", "card", "line", "soft"].map(k => { probe.style.color = `var(--${k})`; return [k, getComputedStyle(probe).color]; })); probe.remove(); }
    const K = this.col, cy = Math.cos(this.yaw * DEG), sy = Math.sin(this.yaw * DEG), sp = Math.sin(this.pitch * DEG), cp = Math.cos(this.pitch * DEG), n = map.floors.length, GAP = n > 1 ? Math.min(0.42, 1.3 / n) : 0;
    const raw = (px, py, h, z) => { const X = px - 0.5, Y = py - h / 2; return [X * cy - Y * sy, (X * sy + Y * cy) * sp - z * cp]; };
    let x0 = Infinity, x1 = -Infinity, y0 = Infinity, y1 = -Infinity;
    map.floors.forEach((f, i) => { for (const [a, b] of [[0, 0], [1, 0], [0, f.h], [1, f.h]]) { const [u, v] = raw(a, b, f.h, i * GAP); x0 = Math.min(x0, u); x1 = Math.max(x1, u); y0 = Math.min(y0, v); y1 = Math.max(y1, v); } });
    const S = Math.min((W - 56) / (x1 - x0), (H - 84) / (y1 - y0)) * this.zoom, ox = W / 2 - (x0 + x1) / 2 * S, oy = H / 2 - (y0 + y1) / 2 * S, FI = new Map(map.floors.map((f, i) => [f.id, i]));
    const at = p => { const i = FI.get(p.f), [u, v] = raw(p.x, p.y, map.floors[i].h, i * GAP); return [u * S + ox, v * S + oy]; };
    x.setTransform(dpr, 0, 0, dpr, 0, 0); x.clearRect(0, 0, W, H); x.lineCap = x.lineJoin = "round"; this.hits = [];
    const P = this.g.P, line = (a, b, col, w, dash) => { x.strokeStyle = col; x.lineWidth = w; x.setLineDash(dash || []); x.beginPath(); x.moveTo(...a); x.lineTo(...b); x.stroke(); x.setLineDash([]); };
    const flow = ([a, b]) => { const p = at(P.get(a)), q = at(P.get(b)); line(p, q, K.card, 9); line(p, q, K.way, 5); x.lineDashOffset = -(t / 40) % 22; line(p, q, "#fff", 2, [4, 18]); x.lineDashOffset = 0; };
    const labels = [], links = stairLinks(map);
    map.floors.forEach((f, i) => {
      const cr = [[0, 0], [1, 0], [1, f.h], [0, f.h]].map(([a, b]) => { const [u, v] = raw(a, b, f.h, i * GAP); return [u * S + ox, v * S + oy]; }), poly = (pts, dy = 0) => { x.beginPath(); pts.forEach((p, k) => (k ? x.lineTo(p[0], p[1] + dy) : x.moveTo(p[0], p[1] + dy))); x.closePath(); }, thick = Math.max(3, 9 * cp);
      x.fillStyle = this.dark ? "#22332a" : "#b9cbc1"; poly(cr, thick); x.fill(); x.globalAlpha = i ? 0.9 : 1; x.fillStyle = this.dark ? "#dfe9e3" : "#fff"; poly(cr); x.fill();
      const im = this.images.get(f.id);
      if (im?.complete && im.naturalWidth) { x.save(); poly(cr); x.clip(); const [u, v] = raw(0, 0, f.h, i * GAP), k = 1 / im.naturalWidth; x.setTransform(dpr * cy * S * k, dpr * sy * sp * S * k, dpr * -sy * S * k, dpr * cy * sp * S * k, dpr * (u * S + ox), dpr * (v * S + oy)); x.globalAlpha = i ? 0.8 : 0.95; x.drawImage(im, 0, 0, im.naturalWidth, f.h * im.naturalWidth); x.restore(); }
      x.globalAlpha = 1; x.strokeStyle = this.dark ? "#3d5a4b" : "#8ba497"; x.lineWidth = 1.2; poly(cr); x.stroke();
      const left = cr.reduce((a, b) => (b[0] < a[0] ? b : a)); labels.push({t: f.name, x: clamp(left[0], 8, W), y: left[1] - 14, big: true});
      for (const [a, b] of map.paths) if (P.get(a).f === f.id) line(at(P.get(a)), at(P.get(b)), "rgba(80,100,90,.45)", 2);
      for (const e of this.flow.values()) if (P.get(e[0]).f === f.id && P.get(e[1]).f === f.id) flow(e);
      for (const p of map.points) {
        if (p.f !== f.id || (p.t === "path" && !this.closed.has(p.id))) continue;
        const [u, v] = at(p), shut = this.closed.has(p.id), stuck = this.stuck.has(p.id), door = p.t === "exit" || p.t === "entry", r = door ? 10 : p.t === "spot" ? 6 : 8, col = shut || stuck ? K.bad : door ? K.way : p.t === "stairs" ? K.stairs : p.t === "refuge" ? K.safe : p.t === "spot" ? K.spot : "#8a948e";
        this.hits.push({id: p.id, x: u, y: v});
        if (door) { x.strokeStyle = col; x.lineWidth = 3; x.beginPath(); x.moveTo(u, v); x.lineTo(u, v - 22 * cp - 4); x.stroke(); }
        const top = door ? v - 22 * cp - 4 : v; x.fillStyle = col; x.strokeStyle = "#fff"; x.lineWidth = 2; x.beginPath(); x.arc(u, top, r, 0, 7); x.fill(); x.stroke(); if (door) this.hits.push({id: p.id, x: u, y: top});
        if (this.pick === p.id) { x.strokeStyle = K.ink; x.lineWidth = 2.5; x.beginPath(); x.arc(u, top, r + 5, 0, 7); x.stroke(); }
        if (shut) { x.strokeStyle = "#fff"; x.lineWidth = 2.5; x.beginPath(); x.moveTo(u - 4, top - 4); x.lineTo(u + 4, top + 4); x.moveTo(u + 4, top - 4); x.lineTo(u - 4, top + 4); x.stroke(); }
        if (p.n && (door || shut || stuck || this.pick === p.id || p.t === "refuge" || (p.t === "stairs" && W > 520))) labels.push({t: shut ? p.n + ": closed" : stuck ? p.n + ": no way out" : p.n, x: u + r + 5, y: top, col: shut || stuck ? K.bad : null, rank: shut || stuck || this.pick === p.id ? 0 : door ? 1 : 2});
      }
      for (const [a, b] of links) if (P.get(a).f === f.id) { const down = this.flow.get(b + ">" + a), upw = this.flow.get(a + ">" + b); if (down || upw) flow(down || upw); else line(at(P.get(a)), at(P.get(b)), this.closed.has(a) || this.closed.has(b) ? K.bad : K.stairs, 2, [3, 6]); }
    });
    const used = []; x.textBaseline = "middle"; labels.sort((a, b) => (a.big ? -1 : a.rank) - (b.big ? -1 : b.rank));
    for (const l of labels) {
      x.font = `${l.big ? 700 : 600} ${l.big ? 14 : 13}px system-ui,sans-serif`; const w = x.measureText(l.t).width + 12; let lx = clamp(l.x, 4, W - w - 4); const box = [lx, l.y - 11, lx + w, l.y + 11];
      if (used.some(b => box[0] < b[2] && box[2] > b[0] && box[1] < b[3] && box[3] > b[1])) { if (l.rank) continue; }
      used.push(box); x.fillStyle = K.card; x.globalAlpha = 0.9; x.beginPath(); x.roundRect(lx, l.y - 11, w, 22, 7); x.fill(); x.globalAlpha = 1; x.fillStyle = l.col || K.ink; x.fillText(l.t, lx + 6, l.y + 0.5);
    }
  }
}
export {nameOf};
