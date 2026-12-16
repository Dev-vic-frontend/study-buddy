// Offline support. Keeps a copy of the app's pages, code and pictures on the device, so the app
// opens with no internet. Study sets themselves are kept by offline.js and library.js.
//
// Pages and code: try the internet first (so updates arrive at once), and use the saved copy when
// offline or when the network is too slow. Pictures and fonts: use the saved copy at once and
// refresh it in the background. The AI (/api) and the account database always need the internet.

const VERSION = "2026-12-14s";
const CACHE = `sb-${VERSION}`;
const SLOW_MS = 4000; // a weak network: show the saved copy instead of waiting longer

const CORE = [
  "/", "/app", "/privacy", "/help", "/lecturers",
  "/styles.css", "/landing.css", "/theme.js", "/icons.js", "/icons.svg", "/today.js", "/buddy.js", "/tutor.js", "/mood.js", "/talk.js", "/talk-core.js", "/amara-voice.js", "/images/mentor-nora.jpg", "/images/mentor-kai.jpg", "/pwa.js", "/favicon.svg", "/manifest.webmanifest",
  "/app.js", "/auth.js", "/library.js", "/offline.js", "/markdown.js", "/math.js", "/fun.js", "/video.js",
  "/voice.js", "/scan.js", "/srs.js", "/exam.js", "/pdf.js", "/plan.js", "/past.js", "/reminder.js",
  "/explain.js", "/progress.js", "/xp.js", "/xp-ui.js", "/lecture.js", "/sumviews.js", "/cgpa.js", "/rooms.js", "/challenge.js", "/battle.js", "/duel.js", "/studyroom.js", "/learnmap.js", "/teach.js", "/hub.js", "/reel.js", "/prep.js", "/scholar.js", "/sync.js",
  "/vendor/katex/katex.mjs", "/vendor/katex/katex.min.css",
  "/samples/photosynthesis-set.json", "/data/ccmas.json", "/data/universities.json", "/data/scholarships.json", "/region.js", "/langpicker.js", "/i18n.js",
  "/images/icons/icon-192.png", "/images/icons/apple-touch-icon.png",
];

self.addEventListener("install", (e) => {
  e.waitUntil((async () => {
    const c = await caches.open(CACHE);
    // One missing file shouldn't stop the rest from being saved.
    await Promise.all(CORE.map((u) => c.add(new Request(u, { cache: "reload" })).catch(() => {})));
    await self.skipWaiting();
  })());
});

self.addEventListener("activate", (e) => {
  e.waitUntil((async () => {
    for (const k of await caches.keys()) if (k.startsWith("sb-") && k !== CACHE) await caches.delete(k);
    await self.clients.claim();
  })());
});

const FONT_HOSTS = ["fonts.googleapis.com", "fonts.gstatic.com"];

self.addEventListener("fetch", (e) => {
  const req = e.request;
  if (req.method !== "GET") return;
  const url = new URL(req.url);
  if (FONT_HOSTS.includes(url.hostname)) return e.respondWith(savedFirst(req));
  if (url.origin !== location.origin) return; // the account database, Google sign-in and so on
  if (url.pathname.startsWith("/api/")) return; // the AI needs the internet
  if (req.mode === "navigate") return e.respondWith(page(req, url));
  if (/\.(js|mjs|css|json|webmanifest)$/.test(url.pathname)) return e.respondWith(freshFirst(req));
  e.respondWith(savedFirst(req)); // pictures, fonts, PDFs
});

/** A page: the newest one if the internet answers in time, else the saved one. */
async function page(req, url) {
  const key = url.pathname.replace(/\.html$/, "").replace(/\/index$/, "/") || "/";
  const res = await freshFirst(req, key);
  if (res.ok || res.type === "opaqueredirect") return res;
  const c = await caches.open(CACHE);
  return (await c.match(key)) || (key.startsWith("/app") ? await c.match("/app") : await c.match("/")) || res;
}

/** Internet first, with a time limit; the saved copy when offline or slow. */
async function freshFirst(req, key = req) {
  const c = await caches.open(CACHE);
  const net = fetch(req).then((res) => {
    if (res.ok && res.type === "basic" && !res.redirected) c.put(key, res.clone());
    return res;
  });
  const saved = c.match(key, { ignoreSearch: true });
  try {
    return await Promise.race([
      net,
      new Promise((resolve, reject) => setTimeout(async () => ((await saved) ? resolve(await saved) : reject(new Error("slow"))), SLOW_MS)),
    ]);
  } catch {
    return (await saved) || net.catch(() => Response.error()); // no saved copy: keep waiting for the internet
  }
}

/** The saved copy at once (refreshed in the background); the internet the first time. */
async function savedFirst(req) {
  const c = await caches.open(CACHE);
  const saved = await c.match(req);
  const net = fetch(req).then((res) => {
    if (res.ok || res.type === "opaque") c.put(req, res.clone());
    return res;
  });
  if (saved) {
    net.catch(() => {});
    return saved;
  }
  return net.catch(() => Response.error());
}
