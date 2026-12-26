// Shared by the CrowdHawk pages. Text always goes in with textContent, never as HTML, so a typed name can't run code.
export const $ = id => document.getElementById(id);
export function h(tag, attrs = {}, ...kids) {
  const el = document.createElement(tag);
  for (const [k, v] of Object.entries(attrs)) {
    if (v == null || v === false) continue;
    if (k === "on") for (const [e, fn] of Object.entries(v)) el.addEventListener(e, fn);
    else if (k === "text") el.textContent = v; else if (k === "cls") el.className = v; else el.setAttribute(k, v === true ? "" : v);
  }
  for (const kid of kids.flat(Infinity)) if (kid != null && kid !== false) el.append(kid instanceof Node ? kid : document.createTextNode(String(kid)));
  return el;
}
export const store = {get(k) { try { return localStorage.getItem("crowdhawk." + k) || ""; } catch { return ""; } }, set(k, v) { try { if (v) localStorage.setItem("crowdhawk." + k, v); else localStorage.removeItem("crowdhawk." + k); } catch { /* storage blocked */ } }};
let cfg;
export const config = async () => cfg || (cfg = await (await fetch("config.json", {cache: "no-cache"})).json());
export async function call(method, path, body) {
  const {apiBase} = await config(), headers = {}, token = store.get("session");
  if (body) headers["Content-Type"] = "application/json";
  if (token) headers.Authorization = "Bearer " + token;
  let r; try { r = await fetch(apiBase + path, {method, headers, body: body ? JSON.stringify(body) : undefined, credentials: "omit", cache: "no-store"}); } catch { throw Object.assign(new Error("No internet connection."), {offline: true}); }
  const d = await r.json().catch(() => ({}));
  if (!r.ok) { if (r.status === 401) store.set("session", ""); throw Object.assign(new Error(d.error || "That didn't work. Try again."), {status: r.status, private: !!d.private}); }
  return d;
}
let tt; export function toast(m) { const t = $("toast"); t.textContent = m; t.classList.add("show"); clearTimeout(tt); tt = setTimeout(() => t.classList.remove("show"), 3500); }
export const loadScript = src => new Promise((ok, no) => { if (document.querySelector(`script[src="${src}"]`)) return ok(); const s = h("script", {src}); s.onload = () => ok(); s.onerror = () => { s.remove(); no(new Error("This needs an internet connection. Try again.")); }; document.head.append(s); });

// Runs fn now and again after the seconds it returns, but only while the page is on screen.
export function keepFresh(fn) {
  let timer, busy = false;
  const go = async () => { clearTimeout(timer); if (busy) return; if (document.hidden) return; busy = true; let s = 15; try { s = await fn(); } catch { /* shown by fn */ } busy = false; if (s) timer = setTimeout(go, s * 1000); };
  document.addEventListener("visibilitychange", () => { if (!document.hidden) go(); });
  go(); return go;
}
// A button that asks for a second tap before it does something that can't be undone.
export const twice = (text, sure, fn, cls = "mini") => { let t; const b = h("button", {cls, type: "button"}, text); b.addEventListener("click", async () => { if (!t) { b.textContent = sure; t = setTimeout(() => { t = 0; b.textContent = text; }, 4000); return; } try { await fn(); } catch (e) { toast(e.message); } }); return b; };

// Puts CrowdHawk on the phone or computer like any other app. The files are kept there, so it opens even with no internet.
export function installer(btn, note) {
  if ("serviceWorker" in navigator && isSecureContext) navigator.serviceWorker.register("sw.js").catch(() => {});
  if (matchMedia("(display-mode: standalone)").matches || navigator.standalone || window.inPlayApp) return;
  let ask; btn.hidden = false;
  addEventListener("beforeinstallprompt", e => { e.preventDefault(); ask = e; });
  addEventListener("appinstalled", () => { btn.hidden = note.hidden = true; });
  btn.addEventListener("click", async () => { if (ask) { ask.prompt(); await ask.userChoice; ask = null; } else note.hidden = !note.hidden; });
}
// Shows Google's own button, and keeps the sign-in on this device.
export async function googleButton(el, done, failed) {
  const {googleClientId} = await config(); await loadScript("https://accounts.google.com/gsi/client");
  google.accounts.id.initialize({client_id: googleClientId, auto_select: false, use_fedcm_for_prompt: true, callback: async r => { try { store.set("session", (await call("POST", "/auth/google", {credential: r.credential})).token); done(); } catch (e) { failed(e); } }});
  el.replaceChildren(); google.accounts.id.renderButton(el, {theme: "outline", size: "large", text: "signin_with", shape: "pill", width: 260});
}
let paddle;
export async function getPaddle(onDone = () => {}) {
  if (!paddle) { await loadScript("https://cdn.paddle.com/paddle/v2/paddle.js"); Paddle.Initialize({token: (await config()).paddleClientToken, eventCallback: e => { if (e?.name === "checkout.completed") paddle.done(); }}); paddle = {P: Paddle}; }
  paddle.done = onDone; return paddle.P;
}
// Prices for where the visitor is, before tax. If Paddle can't be reached, the server's own rupee or dollar price shows.
export async function localPrices(pl) {
  const out = Object.fromEntries(pl.plans.map(p => [p.kind, pl.currency === "INR" ? "₹" + p.inr.toLocaleString("en-IN") : "$" + p.usd]));
  try {
    const r = await (await getPaddle()).PricePreview({items: pl.plans.map(p => ({priceId: p.priceId, quantity: 1}))});
    for (const l of r.data.details.lineItems) { const p = pl.plans.find(x => x.priceId === l.price.id); if (p) out[p.kind] = l.formattedTotals.subtotal.replace(/\.00$/, ""); }
  } catch { /* keep the fallback */ }
  return out;
}

export const when = t => new Date(t).toLocaleString(undefined, {day: "numeric", month: "short", year: "numeric", hour: "numeric", minute: "2-digit"});
export const imgUrl = async id => (id ? (await config()).apiBase + "/img/" + id : "");
