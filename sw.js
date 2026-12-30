// Permite abrir Mooncalc sin internet o con mala señal: los archivos salen de una
// copia completa guardada en el dispositivo. Al publicar cambios hay que ejecutar
// `npm run version`, que cambia el nombre de la copia; el navegador la descarga
// entera y la usa en la siguiente visita. Las fotos del cielo no se incluyen por
// su tamaño.

const COPIA = "mooncalc-1c1dc3ec07";
const ARCHIVOS = [
  "./", "estilo.css", "tema.js", "app.js", "astro.js", "tablas.js", "fechas.js", "planificador.js",
  "config.js", "dom.js", "equipo.js", "buscador.js", "catalogo.js", "objetos.js", "optica.js", "grafico.js",
  "encuadre.js", "manifest.webmanifest", "iconos/mooncalc.svg", "iconos/icono-192.png",
];

self.addEventListener("install", (e) => {
  e.waitUntil(caches.open(COPIA).then((c) => c.addAll(ARCHIVOS.map((a) => new Request(a, { cache: "reload" })))).then(() => self.skipWaiting()));
});

self.addEventListener("activate", (e) => {
  // En GitHub Pages el dominio se comparte: solo se borran copias propias.
  const viejas = (n) => n.startsWith("mooncalc-") && n !== COPIA;
  e.waitUntil(
    caches.keys()
      .then((nombres) => Promise.all(nombres.filter(viejas).map((n) => caches.delete(n))))
      .then(() => self.clients.claim()),
  );
});

self.addEventListener("fetch", (e) => {
  if (e.request.method !== "GET" || new URL(e.request.url).origin !== location.origin) return;
  e.respondWith(
    caches.open(COPIA)
      .then((c) => c.match(e.request, { ignoreSearch: true }))
      .then((r) => r ?? fetch(e.request)),
  );
});
