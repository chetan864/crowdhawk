// Keeps CrowdHawk's own files, and floor pictures already seen, on the device. A map opened once still opens with no internet.
const CACHE = "crowdhawk-1.1.3", MAPS = "crowdhawk-maps";
const SHELL = ["./", "index.html", "staff.html", "go.html", "api.html", "runbooks.html", "privacy.html", "terms.html", "app.css", "peel.css", "lib.js", "inapp.js", "delete-account.html", "route.js", "view3d.js", "flat.js", "home.js", "staff.js", "go.js", "sample.js", "imdf.js", "media/plan-0.svg", "media/plan-1.svg", "media/plan-2.svg", "config.json", "vendor/qrcode.js", "manifest.webmanifest", "icons/icon-192.png", "icons/icon-512.png", "icons/maskable-512.png"];
self.addEventListener("install", e => { e.waitUntil(caches.open(CACHE).then(c => c.addAll(SHELL)).then(() => self.skipWaiting())); });
self.addEventListener("activate", e => { e.waitUntil(caches.keys().then(ks => Promise.all(ks.filter(k => k.startsWith("crowdhawk-") && k !== CACHE && k !== MAPS).map(k => caches.delete(k)))).then(() => self.clients.claim())); });
self.addEventListener("fetch", e => {
  const url = new URL(e.request.url); if (e.request.method !== "GET") return;
  if (/^\/img\/[a-f0-9]{24}$/.test(url.pathname) && url.origin !== self.location.origin) {   // a floor picture never changes, so the saved copy is right
    e.respondWith(caches.open(MAPS).then(async c => { const had = await c.match(url.href); if (had) return had; const r = await fetch(url.href, {mode: "cors", credentials: "omit"}); if (r.ok) { const keys = await c.keys(); if (keys.length > 60) await c.delete(keys[0]); await c.put(url.href, r.clone()); } return r; })); return;
  }
  if (url.origin !== self.location.origin || !url.pathname.includes("/crowdhawk/") || /\/media\/.*\.(mp4|png|jpg|vtt)$/.test(url.pathname)) return;
  // The newest file first, but not for long: in an emergency a slow network must not keep the page blank.
  const saved = async () => (await caches.match(url.origin + url.pathname)) || (e.request.mode === "navigate" ? caches.match("go.html") : null);
  const live = fetch(e.request.mode === "navigate" ? new Request(e.request.url, {cache: "no-cache"}) : new Request(e.request, {cache: "no-cache"})).then(r => { if (r.ok) { const copy = r.clone(); caches.open(CACHE).then(c => c.put(url.origin + url.pathname, copy)); } return r; });
  e.respondWith((async () => { const slow = new Promise(r => setTimeout(r, 2500, "slow")); try { const r = await Promise.race([live, slow]); if (r !== "slow") return r; } catch { return (await saved()) || Response.error(); } live.catch(() => {}); return (await saved()) || live; })());
});
