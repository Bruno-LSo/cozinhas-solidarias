// Service worker: guarda a casca do app para abrir rápido e mostra as notificações push.
const VERSAO = "cozinhas-v1.0.1";
const CASCA = ["./", "./index.html", "./css/app.css", "./js/app.js", "./js/api.js", "./js/ui.js", "./js/icones.js", "./js/config.js",
  "./js/efeitos.js", "./js/pontos.js", "./js/push.js", "./img/icone-192.png", "./manifest.webmanifest"];

self.addEventListener("install", (e) => {
  e.waitUntil(caches.open(VERSAO).then((c) => c.addAll(CASCA)).then(() => self.skipWaiting()));
});
self.addEventListener("activate", (e) => {
  e.waitUntil(caches.keys().then((ks) => Promise.all(ks.filter((k) => k !== VERSAO).map((k) => caches.delete(k)))).then(() => self.clients.claim()));
});
// Rede primeiro para os arquivos do app (sempre a versão nova quando há internet); cache como reserva
self.addEventListener("fetch", (e) => {
  const u = new URL(e.request.url);
  if (e.request.method !== "GET" || u.origin !== location.origin) return;
  e.respondWith(fetch(e.request).then((r) => {
    const copia = r.clone();
    caches.open(VERSAO).then((c) => c.put(e.request, copia));
    return r;
  }).catch(() => caches.match(e.request).then((r) => r || caches.match("./index.html"))));
});

self.addEventListener("push", (e) => {
  let d = {};
  try { d = e.data.json(); } catch { d = { titulo: "Cozinhas Solidárias", corpo: e.data?.text() ?? "" }; }
  e.waitUntil(self.registration.showNotification(d.titulo || "Cozinhas Solidárias", {
    body: d.corpo || "", icon: "./img/icone-192.png", badge: "./img/emblema-96.png", tag: d.id ? `n-${d.id}` : undefined,
    data: { link: d.link || "#/notificacoes" }, renotify: false,
  }));
});
self.addEventListener("notificationclick", (e) => {
  e.notification.close();
  const alvo = new URL("./" + (e.notification.data?.link || ""), self.registration.scope).href;
  e.waitUntil(self.clients.matchAll({ type: "window", includeUncontrolled: true }).then((cs) => {
    for (const c of cs) if (c.url.startsWith(self.registration.scope)) { c.focus(); return c.navigate(alvo); }
    return self.clients.openWindow(alvo);
  }));
});
