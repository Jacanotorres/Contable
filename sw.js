/* Guarda la app en el celular para que abra sin internet.
   Los datos de Supabase nunca pasan por aquí. */
"use strict";
var VERSION = "cont-v5";
var LIBRERIA = "https://cdn.jsdelivr.net/npm/@supabase/supabase-js@2.119.2/dist/umd/supabase.js";
var ARCHIVOS = [
  "./", "index.html", "app.css", "manifest.webmanifest",
  "js/config.js", "js/logica.js", "js/almacen.js", "js/api.js", "js/sync.js", "js/excel-estilos.js", "js/excel.js", "js/carros.js", "js/app.js",
  "icons/icono-180.png", "icons/icono-192.png", "icons/icono-512.png",
  LIBRERIA
];

self.addEventListener("install", function (e) {
  e.waitUntil(caches.open(VERSION).then(function (c) {
    return c.addAll(ARCHIVOS.map(function (u) { return new Request(u, { cache: "reload" }); }));
  }).then(function () { return self.skipWaiting(); }));
});

self.addEventListener("activate", function (e) {
  e.waitUntil(caches.keys().then(function (claves) {
    return Promise.all(claves.filter(function (k) { return k.startsWith("cont-") && k !== VERSION; })
      .map(function (k) { return caches.delete(k); }));
  }).then(function () { return self.clients.claim(); }));
});

/* Con internet se usa la versión nueva; si no responde en 4 s, la guardada. */
async function redPrimero(peticion) {
  var cache = await caches.open(VERSION);
  var control = new AbortController();
  var reloj = setTimeout(function () { control.abort(); }, 4000);
  try {
    var r = await fetch(peticion.url, { signal: control.signal, cache: "no-cache" });
    if (r.ok) { await cache.put(peticion, r.clone()); return r; }
    return (await cache.match(peticion, { ignoreSearch: true })) || r;
  } catch (err) {
    var guardada = await cache.match(peticion, { ignoreSearch: true });
    if (guardada) return guardada;
    throw err;
  } finally {
    clearTimeout(reloj);
  }
}

self.addEventListener("fetch", function (e) {
  var p = e.request;
  if (p.method !== "GET") return;
  if (p.url === LIBRERIA) {
    e.respondWith(caches.match(LIBRERIA).then(function (r) { return r || fetch(p); }));
    return;
  }
  if (p.url.startsWith(self.registration.scope)) e.respondWith(redPrimero(p));
});
