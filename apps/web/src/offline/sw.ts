// The service worker: keeps the page and everything it loads (the build
// lists them, scripts/webBuild.ts) so the fly opens again without a network.
// The page is asked for from the network first, so a new version shows as
// soon as there is one; the files it loads have their contents in their
// names, so a kept copy is always right. The brain is not here: the page
// keeps it itself (brain/download.ts), with its own progress and checks.
//
// A new version waits until every tab of the old one has closed, so a page
// left open as a wallpaper keeps the files it was started with.

declare const __FLY_PRECACHE__: string[];
declare const __FLY_VERSION__: string;

const worker = self as unknown as ServiceWorkerGlobalScope;
const scope = new URL(worker.registration.scope);
// Older workers delete every fly-page-* cache and can share one across
// installs. Stay out of their namespace and retire only our own versions.
const INSTALL = `fly:${encodeURIComponent(scope.href)}:`;
const PAGE_CACHE = `${INSTALL}page:`;
const CACHE = `${PAGE_CACHE}${__FLY_VERSION__}`;
// A waiting worker must not bring back a policy the active one saw withdrawn.
const POLICY_CACHE = `${INSTALL}policy`;
const POLICY = "privacy/index.html";
const keptPolicy = () => caches.match(POLICY, { cacheName: POLICY_CACHE });
const isPolicy = (url: URL) => url.origin === scope.origin && url.pathname.startsWith(scope.pathname) &&
  /^privacy(?:\/|\/index\.html)?$/.test(url.pathname.slice(scope.pathname.length));
/** Long enough for a slow connection to answer, short enough that a dead one doesn't hold the page up. */
const PAGE_TIMEOUT_MS = 4000;
/** The brain's parts, beside the page wherever it lives: the page fetches and keeps those itself. */
const BRAIN = new URL("brain/", scope).pathname;
const SUPPORT = new URL("support", scope).pathname;

worker.addEventListener("install", (event) => {
  const files = __FLY_PRECACHE__;
  event.waitUntil(caches.open(CACHE).then(async (cache) => {
    await cache.addAll(files.filter((file) => file !== POLICY));
    if (files.includes(POLICY) || (await keptPolicy())?.ok) {
      // A failed policy download needn't prevent installing the game.
      await policyFromNetwork(new Request(new URL(POLICY, scope))).catch(() => {});
    }
  }));
});

worker.addEventListener("activate", (event) => {
  event.waitUntil(caches.keys().then((keys) => Promise.all(keys.filter((key) => key.startsWith(PAGE_CACHE) && key !== CACHE).map((key) => caches.delete(key)))));
});

worker.addEventListener("fetch", (event) => {
  const request = event.request;
  const url = new URL(request.url);
  if (request.method !== "GET" || url.origin !== worker.location.origin || url.pathname.startsWith(BRAIN)) return;
  // Help can change or disappear independently of the installed game.
  if (url.pathname === SUPPORT || url.pathname.startsWith(`${SUPPORT}/`)) {
    event.respondWith(fetch(request, { cache: "no-store" }));
    return;
  }
  const policy = isPolicy(url);
  if (policy && request.headers.has("Range")) return;
  if (policy || request.mode === "navigate") {
    const fresh = policy ? policyFromNetwork(request) : fetch(request);
    // A slow reply can still publish or withdraw the policy after we answered from the cache.
    if (policy) event.waitUntil(fresh.catch(() => {}));
    event.respondWith(page(fresh, policy));
    return;
  }
  event.respondWith(caches.match(request, { cacheName: CACHE }).then((kept) => kept ?? fetch(request)));
});

const absent = () => new Response(null, { status: 404 });
const withdrawn = (response: Response) => response.status === 404 || response.status === 410;
const REQUESTED = "X-Flies-Policy-Requested";
let lastRequest = 0;
let localWrite: Promise<unknown> = Promise.resolve();

/** Publication can change while this worker is still installed, in either direction. */
async function policyFromNetwork(request: Request): Promise<Response> {
  // The active and installing workers can both be fetching. Order their
  // answers by request start, even when the older body takes longer to read.
  const micros = Math.floor((performance.timeOrigin + performance.now()) * 1000);
  const started = lastRequest = Math.max(lastRequest + 1, micros);
  let response = await fetch(request, { cache: "no-store", mode: "same-origin", redirect: "follow" });
  // Check the destination too. A navigation cannot replay the redirect chain
  // from a host that canonicalizes index.html to its directory.
  if (response.redirected) response = isPolicy(new URL(response.url)) ? new Response(response.body, response) : absent();
  // A static host's fallback can return the game with status 200. Only keep
  // the HTML policy (scripts/notices.ts), including during installation.
  if (response.ok) {
    const html = response.status === 200 && /^text\/html\b/i.test(response.headers.get("Content-Type") ?? "");
    if (!html || !/<(?:title|h1)\b[^>]*>\s*Privacy\b/i.test(await response.clone().text())) response = absent();
  }
  if (!response.ok && !withdrawn(response)) return response;
  const save = async () => {
    const cache = await caches.open(POLICY_CACHE);
    const kept = await cache.match(POLICY);
    if (kept && Number(kept.headers.get(REQUESTED)) > started) return kept;
    // Keep an empty 404 so About can distinguish withdrawal from an outage.
    const copy = response.ok ? new Response(response.clone().body, response) : absent();
    copy.headers.set(REQUESTED, String(started));
    await cache.put(POLICY, copy);
    // The reader may already be open in another tab, even on a first visit.
    const tabs = await worker.clients.matchAll({ type: "window", includeUncontrolled: true });
    for (const tab of tabs) if (tab.url.startsWith(scope.href)) tab.postMessage(POLICY_CACHE);
    return response;
  };
  try {
    if (navigator.locks) return await navigator.locks.request(POLICY_CACHE, save);
    // Older browsers can still serialize cache changes within this worker.
    const write = localWrite.then(save, save);
    localWrite = write;
    return await write;
  } catch { /* Storage failure must not hide the network's answer. */ }
  return response;
}

/** The page from the network, or the kept one if the network fails, is too slow, or answers with an error (a host that is up but failing). */
async function page(fresh: Promise<Response>, policy: boolean): Promise<Response> {
  const kept = policy ? keptPolicy : () => caches.match("./", { cacheName: CACHE });
  const late = new Promise<undefined>((resolve) => setTimeout(resolve, PAGE_TIMEOUT_MS));
  try {
    const first = await Promise.race([fresh, late]);
    if (first && (first.ok || (policy && withdrawn(first)))) return first;
    return (await kept()) ?? first ?? (await fresh);
  } catch {
    return (await kept()) ?? (policy ? absent() : Response.error());
  }
}
