import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { test } from "node:test";
import { setImmediate as flush } from "node:timers/promises";
import { InTurn } from "../src/brain/create.ts";
import { ATTEMPTS, BRAIN_CACHE, BRAIN_MODULE_CACHE, BrainDownload, BrainFiles, BrainLoadError } from "../src/brain/download.ts";
import type { BrainFile } from "../src/brain/download.ts";

const BASE = "https://fly.example/app/";
const sha = (bytes: Uint8Array) => createHash("sha256").update(bytes).digest("hex");

/** A made-up brain in parts, as the build records it, and the parts' bytes by address. */
function brainFile(seed = 1, partBytes = 20_000): { file: BrainFile; whole: Uint8Array; served: Map<string, Uint8Array> } {
  const whole = new Uint8Array(50_000);
  let x = seed;
  for (let i = 0; i < whole.length; i++) whole[i] = (x = (Math.imul(x, 1103515245) + 12345) >>> 0) >>> 24;
  const served = new Map<string, Uint8Array>();
  const parts: BrainFile["parts"] = [];
  for (let at = 0, i = 0; at < whole.length; at += partBytes, i++) {
    const bytes = whole.slice(at, at + partBytes);
    const url = `brain/connectome.${i}.${sha(bytes).slice(0, 16)}.bin`;
    parts.push({ url, bytes: bytes.length, sha256: sha(bytes) });
    served.set(`${BASE}${url}`, bytes);
  }
  return { file: { bytes: whole.length, parts }, whole, served };
}

type Serve = { failAfter?: number; status?: number; ignoreRange?: boolean; swap?: Uint8Array };

/** A server for `served`, honouring Range unless told not to; `how` decides each request's fate. */
function server(served: Map<string, Uint8Array>, how: (url: string, n: number) => Serve = () => ({})) {
  const requests: { url: string; range: string | null }[] = [];
  const fetch = (async (input: RequestInfo | URL, init?: RequestInit) => {
    const url = String(input);
    const range = new Headers(init?.headers).get("range");
    requests.push({ url, range });
    const { failAfter, status = 200, ignoreRange, swap } = how(url, requests.filter((r) => r.url === url).length);
    const body = swap ?? served.get(url);
    if (!body || status !== 200) return new Response(null, { status: body ? status : 404 });
    const from = range && !ignoreRange ? Number(/bytes=(\d+)-/.exec(range)![1]) : 0;
    const part = body.subarray(from);
    let sent = 0;
    const stream = new ReadableStream<Uint8Array>({
      pull(controller) {
        if (failAfter !== undefined && from + sent >= failAfter) return controller.error(new TypeError("network"));
        if (sent >= part.length) return controller.close();
        const end = Math.min(part.length, sent + 4096, failAfter !== undefined ? failAfter - from : Infinity);
        controller.enqueue(part.slice(sent, end));
        sent = end;
      },
    });
    const headers = from > 0 ? { "content-range": `bytes ${from}-${body.length - 1}/${body.length}` } : undefined;
    return new Response(stream, { status: from > 0 ? 206 : 200, headers });
  }) as typeof globalThis.fetch;
  return { fetch, requests };
}

/** An in-memory Cache API, a cache for each name, with an optional quota over all of them; `entries` is the brain's. */
function cacheStorage({ quota = Infinity } = {}) {
  const caches = new Map<string, Map<string, Uint8Array>>();
  const stored = () => [...caches.values()].flatMap((c) => [...c.values()]).reduce((sum, b) => sum + b.length, 0);
  const key = (request: RequestInfo | URL) => (typeof request === "string" ? request : request instanceof URL ? request.href : request.url);
  const open = (name: string) => {
    if (!caches.has(name)) caches.set(name, new Map());
    const entries = caches.get(name)!;
    return {
      match: async (request: RequestInfo | URL) => {
        const bytes = entries.get(key(request));
        return bytes ? new Response(bytes.slice()) : undefined;
      },
      put: async (request: RequestInfo | URL, response: Response) => {
        const bytes = new Uint8Array(await response.arrayBuffer());
        if (stored() + bytes.length > quota) throw Object.assign(new Error("full"), { name: "QuotaExceededError" });
        entries.set(key(request), bytes);
      },
      keys: async () => [...entries.keys()].map((url) => new Request(url)),
      delete: async (request: RequestInfo | URL) => entries.delete(key(request)),
    };
  };
  const opened: string[] = [];
  open(BRAIN_CACHE);
  return { entries: caches.get(BRAIN_CACHE)!, opened, storage: { open: async (name: string) => (opened.push(name), open(name)) } as unknown as CacheStorage };
}

const quick = { subtle: crypto.subtle, wait: async () => {} };
const settle = () => new Promise((resolve) => setTimeout(resolve, 0));

test("the first load downloads every part, counting the bytes, and keeps them; the next takes them from the cache", async () => {
  const { file, whole, served } = brainFile();
  const net = server(served);
  const caches = cacheStorage();
  caches.entries.set(`${BASE}brain/connectome.0.0000000000000000.bin`, new Uint8Array(10));
  const first = new BrainDownload(file, BASE, { fetch: net.fetch, caches: caches.storage, ...quick });
  const seen: number[] = [];
  const data = await first.load(() => seen.push(first.received));
  assert.deepEqual(new Uint8Array(data), whole);
  assert.equal(first.from, "network");
  assert.ok(seen.length > 10 && seen.at(-1) === whole.length, "progress as the bytes came");
  assert.ok(seen.every((n, i) => i === 0 || n >= seen[i - 1]), "never backwards");
  await settle();
  assert.equal(first.kept, true);
  assert.deepEqual([...caches.entries.keys()].sort(), first.urls.slice().sort(), "the older brain was let go");
  assert.deepEqual([...new Set(caches.opened)], [BRAIN_CACHE]);

  const second = new BrainDownload(file, BASE, { fetch: net.fetch, caches: caches.storage, ...quick });
  assert.deepEqual(new Uint8Array(await second.load()), whole);
  assert.equal(second.from, "cache");
  assert.equal(net.requests.length, file.parts.length, "no request the second time");
});

test("an update drops only the older parts in its own brain directory", async () => {
  const previous = brainFile();
  const update = brainFile(2);
  const caches = cacheStorage();
  const neighbours = ["https://fly.example/preview/", `${BASE}brain/nested/`, "https://other.example/app/"];
  // These parts were kept by the old downloader in a cache shared across installs.
  for (const base of [BASE, ...neighbours]) {
    for (const [url, bytes] of previous.served) caches.entries.set(url.replace(BASE, base), bytes);
  }
  const net = server(update.served);
  const env = { fetch: net.fetch, caches: caches.storage, ...quick };
  await new BrainDownload(update.file, `${BASE}index.html?brain=wasm`, env).load();
  await settle();
  for (const url of previous.served.keys()) assert.equal(caches.entries.has(url), false, url);
  for (const base of neighbours) {
    const kept = new BrainDownload(previous.file, base, env);
    assert.deepEqual(new Uint8Array(await kept.load()), previous.whole);
    assert.equal(kept.from, "cache", base);
  }
  assert.equal(net.requests.length, update.file.parts.length);
});

test("a part that breaks off carries on from the byte where it stopped", async () => {
  const { file, whole, served } = brainFile();
  const net = server(served, (url, n) => ({ failAfter: url.endsWith(file.parts[1].url) && n === 1 ? 7_000 : undefined }));
  const download = new BrainDownload(file, BASE, { fetch: net.fetch, ...quick });
  assert.deepEqual(new Uint8Array(await download.load()), whole);
  assert.deepEqual(
    net.requests.map((r) => r.range),
    [null, null, "bytes=7000-", null],
  );
});

test("a host that doesn't serve ranges sends the part again, and that works too", async () => {
  const { file, whole, served } = brainFile();
  const net = server(served, (url, n) => ({ ignoreRange: true, failAfter: url.endsWith(file.parts[0].url) && n === 1 ? 9_000 : undefined }));
  const download = new BrainDownload(file, BASE, { fetch: net.fetch, ...quick });
  assert.deepEqual(new Uint8Array(await download.load()), whole);
});

test("cancelling startup during retry backoff settles immediately without another request", async (t) => {
  t.mock.timers.enable({ apis: ["setTimeout"] });
  const boot = new AbortController();
  const { file, served } = brainFile();
  const net = server(served, () => ({ status: 503 }));
  const download = new BrainDownload(file, BASE, { fetch: net.fetch, signal: boot.signal });
  const loading = download.load();
  await flush();
  assert.equal(net.requests.length, 1);
  boot.abort();
  await assert.rejects(loading, { name: "AbortError" });
  t.mock.timers.runAll();
  assert.equal(net.requests.length, 1);
});

test("a connection that keeps breaking off near the same place, on a host without ranges, is reported, not tried for ever", async () => {
  const { file, served } = brainFile();
  const net = server(served, (url, n) => ({ ignoreRange: true, failAfter: url.endsWith(file.parts[0].url) ? 9_000 + (n % 2) * 500 : undefined }));
  const download = new BrainDownload(file, BASE, { fetch: net.fetch, ...quick });
  await assert.rejects(download.load(), (e: BrainLoadError) => e.kind === "download");
  assert.ok(net.requests.length < 10, `${net.requests.length} requests`);
});

test("a part that arrived wrong is asked for again past the browser's HTTP cache", async () => {
  const { file, whole, served } = brainFile();
  const modes: (RequestCache | undefined)[] = [];
  let bad = true;
  const net = server(served, () => ({ swap: bad ? brainFile(2).whole.slice(0, file.parts[0].bytes) : undefined }));
  const fetch = ((input: RequestInfo | URL, init?: RequestInit) => (modes.push(init?.cache), net.fetch(input, init))) as typeof globalThis.fetch;
  const download = new BrainDownload(file, BASE, { fetch, ...quick });
  await assert.rejects(download.load(), (e: BrainLoadError) => e.kind === "damaged");
  bad = false;
  assert.deepEqual(new Uint8Array(await download.load()), whole);
  assert.deepEqual(modes, ["default", "reload", "default", "default"]);
});

test("a page closed halfway: the next visit fetches only the parts it didn't have", async () => {
  const { file, whole, served } = brainFile();
  const caches = cacheStorage();
  let down = true;
  const net = server(served, (url) => (down && url.endsWith(file.parts[2].url) ? { status: 503 } : {}));
  const first = new BrainDownload(file, BASE, { fetch: net.fetch, caches: caches.storage, ...quick });
  await assert.rejects(first.load(), (e: BrainLoadError) => e.kind === "download");
  await settle();
  down = false;
  const before = net.requests.length;
  const second = new BrainDownload(file, BASE, { fetch: net.fetch, caches: caches.storage, ...quick });
  assert.deepEqual(new Uint8Array(await second.load()), whole);
  assert.deepEqual(
    net.requests.slice(before).map((r) => r.url),
    [`${BASE}${file.parts[2].url}`],
  );
});

test("failures say what they are: missing, offline, unreachable, damaged; a damaged part is fetched again from its start", async () => {
  const { file, whole, served } = brainFile();
  const missing = new BrainDownload(file, BASE, { fetch: server(new Map()).fetch, ...quick });
  await assert.rejects(missing.load(), (e: BrainLoadError) => e.kind === "missing");

  let tries = 0;
  const offlineFetch = (async () => {
    tries++;
    throw new TypeError("Failed to fetch");
  }) as typeof fetch;
  const offline = new BrainDownload(file, BASE, { fetch: offlineFetch, online: () => false, ...quick });
  await assert.rejects(offline.load(), (e: BrainLoadError) => e.kind === "offline");
  assert.equal(tries, ATTEMPTS);
  const unreachable = new BrainDownload(file, BASE, { fetch: offlineFetch, online: () => true, ...quick });
  await assert.rejects(unreachable.load(), (e: BrainLoadError) => e.kind === "download");

  const wrong = brainFile(2).whole.slice(0, file.parts[0].bytes);
  let bad = true;
  const net = server(served, () => ({ swap: bad ? wrong : undefined }));
  const damaged = new BrainDownload(file, BASE, { fetch: net.fetch, ...quick });
  await assert.rejects(damaged.load(), (e: BrainLoadError) => e.kind === "damaged");
  bad = false;
  assert.deepEqual(new Uint8Array(await damaged.load()), whole);
  assert.equal(net.requests[1].range, null, "from the start, not resumed");
});

test("a full storage doesn't stop the brain, and is noticed; a damaged kept part is fetched again", async () => {
  const { file, whole, served } = brainFile();
  const full = cacheStorage({ quota: 30_000 });
  const download = new BrainDownload(file, BASE, { fetch: server(served).fetch, caches: full.storage, ...quick });
  assert.deepEqual(new Uint8Array(await download.load()), whole);
  await settle();
  assert.equal(download.kept, false);
  assert.equal(download.storageFull, true);

  const kept = cacheStorage();
  for (const [url, bytes] of served) kept.entries.set(url, bytes.slice());
  kept.entries.get(`${BASE}${file.parts[1].url}`)![100] ^= 1;
  const net = server(served);
  const fresh = new BrainDownload(file, BASE, { fetch: net.fetch, caches: kept.storage, ...quick });
  assert.deepEqual(new Uint8Array(await fresh.load()), whole);
  assert.equal(fresh.from, "network");
  assert.deepEqual(
    net.requests.map((r) => r.url),
    [`${BASE}${file.parts[1].url}`],
  );
  await fresh.discard();
  assert.equal(kept.entries.size, 0, "discarding forgets every part");
});

test("without the Cache API or crypto.subtle (an app's own URL scheme, plain http) it still loads", async () => {
  const { file, whole } = brainFile();
  const served = new Map(file.parts.map((p, i) => [`app://bundle/${p.url}`, whole.slice(i * 20_000, i * 20_000 + p.bytes)]));
  const download = new BrainDownload(file, "app://bundle/index.html", { fetch: server(served).fetch, caches: null, subtle: null, wait: async () => {} });
  assert.equal(download.urls[0], `app://bundle/${file.parts[0].url}`);
  assert.deepEqual(new Uint8Array(await download.load()), whole);
  assert.equal(download.kept, false);
  assert.equal(download.storageFull, false);
});

test("a second data file in a cache of its own leaves the brain's parts alone", async () => {
  const brain = brainFile(1);
  const other = brainFile(3, 30_000);
  const caches = cacheStorage();
  const served = new Map([...brain.served, ...other.served]);
  await new BrainDownload(brain.file, BASE, { fetch: server(served).fetch, caches: caches.storage, ...quick }).load();
  await settle();
  const net = server(served);
  await new BrainDownload(other.file, BASE, { fetch: net.fetch, caches: caches.storage, ...quick }, "fly-anatomy").load();
  await settle();
  assert.deepEqual(caches.opened.slice(-1), ["fly-anatomy"]);
  const again = new BrainDownload(brain.file, BASE, { fetch: net.fetch, caches: caches.storage, ...quick });
  await again.load();
  assert.equal(again.from, "cache");
});

test("the WebAssembly brain comes first and is kept in a cache of its own, counted with the connectome", async () => {
  const brain = brainFile();
  const module = new Uint8Array(3_000).map((_, i) => i * 7);
  const moduleFile: BrainFile = { bytes: module.length, parts: [{ url: "brain/fly-brain.0.abc.wasm", bytes: module.length, sha256: sha(module) }] };
  const served = new Map([...brain.served, [`${BASE}brain/fly-brain.0.abc.wasm`, module]]);
  const net = server(served);
  const caches = cacheStorage();
  const env = { fetch: net.fetch, caches: caches.storage, ...quick };
  const files = new InTurn(new BrainDownload(brain.file, BASE, env), new BrainDownload(moduleFile, BASE, env, BRAIN_MODULE_CACHE));
  assert.equal(files.total, brain.whole.length + module.length);
  assert.equal(files.from, null);
  const seen: number[] = [];
  const loaded = await files.load(() => seen.push(files.received));
  assert.deepEqual(new Uint8Array(loaded.data), brain.whole);
  assert.deepEqual(new Uint8Array(loaded.module!), module);
  assert.equal(net.requests[0].url, `${BASE}brain/fly-brain.0.abc.wasm`, "the small file first");
  assert.ok(seen.includes(module.length), "the first driver can follow the preload before the connectome arrives");
  assert.equal(seen.at(-1), files.total);
  assert.equal(files.from, "network");
  await settle();
  assert.deepEqual([...new Set(caches.opened)].sort(), [BRAIN_CACHE, BRAIN_MODULE_CACHE].sort());

  const again = new BrainFiles(new BrainDownload(brain.file, BASE, env), new BrainDownload(moduleFile, BASE, env, BRAIN_MODULE_CACHE));
  await again.load();
  assert.equal(again.from, "cache");
  assert.equal(net.requests.length, brain.file.parts.length + 1, "nothing fetched the second time");

  const plain = await new BrainFiles(new BrainDownload(brain.file, BASE, env), null).load();
  assert.equal(plain.module, null, "the TypeScript brain needs no module");
});

function offlineUpdate() {
  const brain = brainFile();
  const module = Uint8Array.of(1, 2, 3);
  const part = { url: "brain/fly-brain.0.new.wasm", bytes: module.length, sha256: sha(module) };
  const moduleFile = { bytes: module.length, parts: [part] };
  const caches = cacheStorage();
  for (const [url, bytes] of brain.served) caches.entries.set(url, bytes.slice());
  let online = false;
  const net = server(new Map([...brain.served, [BASE + part.url, module]]), () => online ? {} : { status: 503 });
  const env = { fetch: net.fetch, caches: caches.storage, online: () => online, ...quick };
  const files = new InTurn(new BrainDownload(brain.file, BASE, env), new BrainDownload(moduleFile, BASE, env, BRAIN_MODULE_CACHE), () => !online);
  return { brain, module, url: BASE + part.url, caches, files, requests: net.requests, reconnect: () => { online = true; } };
}

test("an offline update can run the kept connectome without the new module, then fetch just the module online", async () => {
  const { brain, module, url, files, requests, reconnect } = offlineUpdate();
  const seen: number[] = [];
  const offline = await files.load(() => seen.push(files.received / files.total));
  assert.equal(offline.module, null);
  assert.deepEqual(new Uint8Array(offline.data), brain.whole);
  assert.equal(files.from, "cache");
  assert.equal(files.total, brain.file.bytes);
  assert.equal(files.received, brain.file.bytes);
  assert.equal(seen.at(-1), 1);
  assert.equal(requests.length, 0);

  reconnect();
  const next = await files.load();
  assert.deepEqual(new Uint8Array(next.module!), module);
  assert.equal(files.from, "network");
  assert.equal(files.total, brain.file.bytes + module.length);
  assert.equal(files.received, files.total);
  assert.deepEqual(requests.map((r) => r.url), [url]);
});

test("an offline update with a damaged cached part still needs the download, starting with the module", async () => {
  const { brain, module, url, files, caches, requests, reconnect } = offlineUpdate();
  const damaged = BASE + brain.file.parts[1].url;
  caches.entries.get(damaged)![0] ^= 1;
  await assert.rejects(files.load(), { kind: "offline" });
  assert.equal(caches.entries.has(damaged), false);
  assert.equal(files.total, brain.file.bytes + module.length);
  assert.deepEqual(requests.map((r) => r.url), Array(ATTEMPTS).fill(url));

  reconnect();
  const next = await files.load();
  assert.deepEqual(new Uint8Array(next.data), brain.whole);
  assert.deepEqual(requests.slice(ATTEMPTS).map((r) => r.url), [url, damaged]);
});

function webStart(how?: Parameters<typeof server>[1]) {
  const brain = brainFile();
  const module = Uint8Array.of(1, 2, 3);
  const part = { url: "brain/test.wasm", bytes: module.length, sha256: sha(module) };
  const moduleUrl = BASE + part.url;
  const net = server(new Map([...brain.served, [moduleUrl, module]]), how);
  const start = (options: ConstructorParameters<typeof BrainDownload>[2]) => {
    const env = { ...quick, ...options };
    const wasm = new BrainDownload({ bytes: module.length, parts: [part] }, BASE, env, BRAIN_MODULE_CACHE);
    return new InTurn(new BrainDownload(brain.file, BASE, env), wasm, undefined, true);
  };
  return { brain, module, moduleUrl, first: BASE + brain.file.parts[0].url, net, start };
}

test("the first part starts with the module but waits for it before resuming a broken transfer", async () => {
  const { brain, module, moduleUrl, first, net, start } = webStart((url, n) => url === first && n === 1 ? { failAfter: 7_000 } : {});
  let release!: () => void;
  const pending = new Promise<void>((resolve) => { release = resolve; });
  const files = start({ fetch: async (url, options) => {
    const response = await net.fetch(url, options);
    if (String(url) === moduleUrl) await pending;
    return response;
  } });
  const progress: number[] = [];
  const loading = files.load(() => progress.push(files.received));
  await flush();
  assert.equal(files.received, 7_000);
  assert.deepEqual(net.requests.map((r) => r.url), [moduleUrl, first]);
  release();
  const result = await loading;
  assert.deepEqual(net.requests[2], { url: first, range: "bytes=7000-" });
  assert.deepEqual(new Uint8Array(result.data), brain.whole);
  assert.deepEqual(new Uint8Array(result.module!), module);
  assert.ok(progress.every((v, i) => i === 0 || v >= progress[i - 1]));
  assert.equal(progress.at(-1), files.total);
});

test("a damaged module stops at the first part and a retry reuses the verified bytes", async () => {
  const { brain, moduleUrl, first, net, start } = webStart();
  let release!: () => void;
  const pending = new Promise<void>((resolve) => { release = resolve; });
  let broken = true;
  const files = start({ fetch: async (url, options) => {
    if (broken && String(url) === moduleUrl) {
      await pending;
      return new Response(Uint8Array.of(0, 2, 3));
    }
    return net.fetch(url, options);
  } });
  const loading = files.load(() => {
    if (files.connectome.received === brain.file.parts[0].bytes) release();
  });
  await assert.rejects(loading, { kind: "damaged" });
  assert.deepEqual(net.requests.map((r) => r.url), [first]);
  broken = false;
  assert.deepEqual(new Uint8Array((await files.load()).data), brain.whole);
  assert.deepEqual(net.requests.slice(1).map((r) => r.url), [moduleUrl, ...files.connectome.urls.slice(1)]);
});

test("a verified cache hit replaces a cancelled prefix even after eviction", async () => {
  const { brain, moduleUrl, first, net, start } = webStart((url, n) => url === first && n === 1
    ? { failAfter: 3, swap: new Uint8Array(3) } : {});
  const { entries, storage } = cacheStorage();
  let release!: () => void;
  const pending = new Promise<void>((resolve) => { release = resolve; });
  let broken = true;
  const files = start({ caches: storage, fetch: async (url, options) => {
    if (broken && String(url) === moduleUrl) {
      await pending;
      return new Response(null, { status: 404 });
    }
    return net.fetch(url, options);
  } });
  const loading = files.load(() => {
    if (files.connectome.received === 3) release();
  });
  await assert.rejects(loading, { kind: "missing" });
  broken = false;

  // Another tab finishes the same download before this one retries.
  for (const [url, bytes] of brain.served) entries.set(url, bytes);
  assert.deepEqual(new Uint8Array((await files.load()).data), brain.whole);
  assert.equal(files.received, files.total);

  entries.delete(first);
  assert.deepEqual(new Uint8Array((await files.load()).data), brain.whole);
  assert.deepEqual(net.requests.at(-1), { url: first, range: null });
});

test("a missing module cancels a stalled first request before a retry", async (t) => {
  t.mock.timers.enable({ apis: ["setTimeout"] });
  const { brain, moduleUrl, first, net, start } = webStart();
  let broken = true;
  const cancelled: string[] = [];
  const files = start({ fetch: async (url, options) => {
    if (!broken) return net.fetch(url, options);
    if (String(url) === moduleUrl) return new Response(null, { status: 404 });
    return new Promise<Response>((_resolve, reject) => options!.signal!.addEventListener("abort", () => {
      cancelled.push(String(url));
      reject(new DOMException("Aborted", "AbortError"));
    }));
  } });
  await assert.rejects(files.load(), { kind: "missing" });
  assert.deepEqual(cancelled, [first]);
  broken = false;
  assert.deepEqual(new Uint8Array((await files.load()).data), brain.whole);
  assert.deepEqual(net.requests.map((r) => r.url), [moduleUrl, ...files.connectome.urls]);
});

test("a module failure while the connectome cache opens prevents even a late first request", async () => {
  const { moduleUrl, net, start } = webStart(() => ({ status: 404 }));
  const { storage } = cacheStorage();
  const open = storage.open;
  let reads = 0;
  let release!: () => void;
  const pending = new Promise<void>((resolve) => { release = resolve; });
  storage.open = async (name) => {
    const cache = await open(name);
    if (name === BRAIN_CACHE) {
      await pending;
      cache.match = async () => { reads++; return undefined; };
    }
    return cache;
  };
  const files = start({ fetch: net.fetch, caches: storage });
  const failed = assert.rejects(files.load(), { kind: "missing" });
  await flush();
  assert.deepEqual(net.requests.map((r) => r.url), [moduleUrl]);
  release();
  await failed;
  assert.equal(reads, 0);
  assert.deepEqual(net.requests.map((r) => r.url), [moduleUrl]);
});

test("a missing module on an update keeps the previously installed connectome", async () => {
  const { moduleUrl, net, start } = webStart((url, n) => url === moduleUrl && n === 1 ? { status: 404 } : {});
  const old = brainFile(2);
  const cache = cacheStorage();
  for (const [url, bytes] of old.served) cache.entries.set(url, bytes);
  const files = start({ fetch: net.fetch, caches: cache.storage });
  await assert.rejects(files.load(), { kind: "missing" });
  assert.deepEqual([...cache.entries.keys()], [...old.served.keys()]);
  await files.load();
  for (const url of old.served.keys()) assert.equal(cache.entries.has(url), false);
});

test("cancelling graphics startup aborts both live requests", async () => {
  const { start } = webStart();
  const boot = new AbortController();
  let pending = 0;
  const files = start({
    signal: boot.signal,
    fetch: (_url, options) => new Promise((_resolve, reject) => {
      pending++;
      options!.signal!.addEventListener("abort", () => {
        pending--;
        reject(new DOMException("Aborted", "AbortError"));
      });
    }),
  });
  const loading = files.load();
  assert.equal(pending, 2);
  boot.abort();
  await assert.rejects(loading, { name: "AbortError" });
  assert.equal(pending, 0);
});
