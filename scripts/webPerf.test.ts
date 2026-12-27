import assert from "node:assert/strict";
import { test } from "node:test";
import { runInNewContext } from "node:vm";
import { BRAIN_CACHE, BRAIN_MODULE_CACHE } from "../apps/web/src/brain/download.ts";
import { TIMES, timeAt } from "../apps/web/src/scene/light.ts";
import { brainCacheReady, distribution } from "./webPerf.ts";
import { LIGHT_HOURS } from "./webPerfControls.ts";

test("the light wheel reproduces every named scenario and keeps Now distinct from midnight", () => {
  assert.equal(LIGHT_HOURS.clock, null);
  assert.equal(LIGHT_HOURS.night, 0);
  for (const time of TIMES) {
    const hour = LIGHT_HOURS[time];
    assert.ok(Number.isInteger(hour) && hour >= 0 && hour < 24);
    assert.equal(timeAt(hour), time);
  }
});

test("performance summaries retain variance and average the middle pair", () => {
  assert.deepEqual(distribution([9, 1, 3, 5]), { n: 4, median: 4, min: 1, max: 9, p95: 9, samples: [9, 1, 3, 5] });
  assert.equal(distribution([7, 1, 3]).median, 3);
  assert.throws(() => distribution([]));
  assert.throws(() => distribution([NaN]));
});

test("the warm visit waits for every requested part independently of the fly's brain wrapper", async () => {
  const a = { url: "/fly/brain/connectome.0.bin", cacheName: BRAIN_CACHE };
  const b = { url: "/fly/brain/connectome.1.bin", cacheName: BRAIN_CACHE };
  const wasm = { url: "/fly/brain/fly-brain.0.wasm", cacheName: BRAIN_MODULE_CACHE };
  const kept = new Map([[a.url, a.cacheName]]);
  // Playwright serializes the predicate into the page, without any module bindings.
  const caches = { match: async (url: string, { cacheName }: MultiCacheQueryOptions) => kept.get(url) === cacheName ? {} : undefined };
  const ready = runInNewContext(`(${brainCacheReady})`, { caches }) as typeof brainCacheReady;
  assert.equal(await ready([]), false);
  assert.equal(await ready([a, b]), false);
  kept.set(b.url, b.cacheName);
  assert.equal(await ready([a, b]), true, "TypeScript needs only the connectome");
  assert.equal(await ready([a, b, wasm]), false);
  kept.set(wasm.url, wasm.cacheName);
  assert.equal(await ready([a, b, wasm]), true);
});

test("transfer accounting includes completed GET bodies, ranges and no HEAD body", async () => {
  const { mkdtempSync, writeFileSync, rmSync } = await import("node:fs");
  const { tmpdir } = await import("node:os");
  const { join } = await import("node:path");
  const { serveSite } = await import("./serve.ts");
  const dir = mkdtempSync(join(tmpdir(), "fly-perf-transfer-"));
  writeFileSync(join(dir, "index.html"), "hello");
  const sizes: number[] = [];
  const site = await serveSite({ dir, transferred: (_file, bytes) => sizes.push(bytes) });
  try {
    assert.equal(await (await fetch(site.url)).text(), "hello");
    assert.equal(await (await fetch(site.url, { headers: { Range: "bytes=1-3" } })).text(), "ell");
    await fetch(site.url, { method: "HEAD" });
    assert.deepEqual(sizes, [5, 3]);
  } finally { await site.close(); rmSync(dir, { recursive: true, force: true }); }
});
