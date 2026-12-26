import { createHash } from "node:crypto";
import { readdirSync, readFileSync, writeFileSync } from "node:fs";

const files = ["index.html", "manifest.webmanifest", "logo.png", "icon-192.png", "icon-512.png",
  ...readdirSync("dist/assets").sort().map(name => "assets/" + name)];
const hash = createHash("sha256");
for (const file of files) hash.update(file).update(readFileSync("dist/" + file));
const urls = files.map(file => file === "index.html" ? "/" : "/" + file);
const source = `
const version = "bboard-shell-${hash.digest("hex")}";
const files = ${JSON.stringify(urls)};
self.addEventListener("install", event => {
  event.waitUntil(caches.open(version).then(cache =>
    cache.addAll(files.map(path => new Request(path, {cache: "reload"})))));
});
self.addEventListener("activate", event => {
  event.waitUntil(caches.keys().then(keys => Promise.all(keys
    .filter(key => (key.startsWith("bboard-shell-") || key.startsWith("whiteboard-shell-")) && key !== version)
    .map(key => caches.delete(key)))));
});
self.addEventListener("fetch", event => {
  const request = event.request;
  const url = new URL(request.url);
  if (request.method !== "GET" || url.origin !== self.location.origin || !files.includes(url.pathname)) return;
  event.respondWith(caches.open(version).then(async cache => {
    const cached = await cache.match(url.pathname);
    if (request.mode === "navigate") {
      try { return await fetch(request); }
      catch { if (cached) return cached; }
    }
    return cached || fetch(request);
  }));
});
`;
writeFileSync("dist/sw.js", source);
