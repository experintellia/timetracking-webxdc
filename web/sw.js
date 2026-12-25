// Keeps the website itself in the browser, so that it opens without internet.
// The build puts the names of its files and a version made from their content here.
const FILES = self.__FILES__;
const CACHE = "timetracking-" + self.__VERSION__;

self.addEventListener("install", (event) => {
  // the open page has everything it needs already, so nothing has to wait for it
  self.skipWaiting();
  event.waitUntil(
    caches
      .open(CACHE)
      // past the normal cache, which may still have the old index.html
      .then((cache) =>
        cache.addAll(FILES.map((url) => new Request(url, { cache: "reload" }))),
      ),
  );
});

self.addEventListener("activate", (event) => {
  event.waitUntil(
    caches
      .keys()
      .then((names) =>
        Promise.all(
          names
            // other websites can be on the same domain
            .filter((n) => n.startsWith("timetracking-") && n !== CACHE)
            .map((n) => caches.delete(n)),
        ),
      )
      .then(() => self.clients.claim()),
  );
});

self.addEventListener("fetch", (event) => {
  if (event.request.method !== "GET") return;
  event.respondWith(
    caches
      .open(CACHE)
      .then((cache) => cache.match(event.request, { ignoreSearch: true }))
      .then((found) => found ?? fetch(event.request)),
  );
});
