// Guarda só os arquivos do app (não os dados). Sempre tenta a internet primeiro,
// para nunca mostrar uma versão velha quando há conexão.
const VERSAO = "casal-v2";
const ARQUIVOS = [
  "./", "index.html", "styles.css", "app.js", "firebase-config.js", "manifest.webmanifest",
  "notas.js", "icons/chef.png", "icons/moto.png", "icons/icon-192.png"
];

self.addEventListener("install", (e) => {
  e.waitUntil(caches.open(VERSAO).then((c) => c.addAll(ARQUIVOS)).then(() => self.skipWaiting()));
});

self.addEventListener("activate", (e) => {
  e.waitUntil(
    caches.keys()
      .then((ks) => Promise.all(ks.filter((k) => k !== VERSAO).map((k) => caches.delete(k))))
      .then(() => self.clients.claim())
  );
});

self.addEventListener("fetch", (e) => {
  const req = e.request;
  const url = new URL(req.url);
  if (req.method !== "GET" || url.origin !== location.origin) return; // Firebase/Google passam direto
  e.respondWith(
    fetch(req)
      .then((res) => {
        const copia = res.clone();
        caches.open(VERSAO).then((c) => c.put(req, copia));
        return res;
      })
      .catch(() => caches.match(req).then((r) => r || caches.match("index.html")))
  );
});
