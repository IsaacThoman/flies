// Checks a running container, without starting a server or rebuilding it.
// docker compose cp web:/srv/. <scratch-dir>
// node scripts/checkDeploy.ts --url http://localhost/ --dir <scratch-dir>
import assert from "node:assert/strict";
import { readdirSync, readFileSync } from "node:fs";
import path from "node:path";
import { parseArgs } from "node:util";
import { chromium } from "playwright";
import { contextFor, fullChromiumPath, gpuFlags, waitFor } from "./play.ts";
import { cacheControl, contentType } from "./serve.ts";
import { SITE_ASSOCIATION } from "./webBuild.ts";

const { values } = parseArgs({ options: { url: { type: "string", default: "http://localhost/" }, dir: { type: "string", default: "dist" } } });
const base = new URL(values.url);
assert.ok(base.pathname.endsWith("/"), "--url must end in /");
const files = readdirSync(values.dir, { recursive: true, withFileTypes: true })
  .filter((entry) => entry.isFile())
  .map((entry) => path.relative(values.dir, path.join(entry.parentPath, entry.name)).split(path.sep).join("/"));
assert.ok(files.includes("index.html"), "--dir must contain the running image's dist files");
const brains = files.filter((file) => /^brain\/connectome\./.test(file));
assert.ok(brains.length > 0, "the build must include the real brain");

console.log("· HEAD every built file: MIME type, cache lifetime, byte ranges, no encoded brain or PNG");
for (const file of files) {
  const response = await fetch(new URL(file, base), { method: "HEAD", headers: { "Accept-Encoding": "gzip" } });
  assert.equal(response.status, 200, file);
  assert.equal(response.headers.get("content-type")?.split(";")[0], contentType(file).split(";")[0], file);
  assert.equal(response.headers.get("cache-control"), cacheControl(file), file);
  if (/\.bin$|\.png$/.test(file)) {
    assert.equal(response.headers.get("content-encoding"), null, file);
    assert.equal(response.headers.get("accept-ranges"), "bytes", file);
  }
}
const entry = await fetch(base, { method: "HEAD" });
assert.equal(entry.headers.get("cache-control"), "no-cache");
const spa = await fetch(new URL("a-page-that-does-not-exist", base));
assert.equal(spa.status, 200);
assert.equal(spa.headers.get("cache-control"), "no-cache");
assert.match(spa.headers.get("content-type") ?? "", /^text\/html/);
if (files.includes(SITE_ASSOCIATION)) {
  console.log("· App links: JSON at the well-known path, no redirect, matching the built association");
  const response = await fetch(new URL(`/${SITE_ASSOCIATION}`, base), { redirect: "manual" });
  assert.equal(response.status, 200, SITE_ASSOCIATION);
  assert.equal(response.headers.get("location"), null, "the association must not redirect");
  assert.equal(response.headers.get("content-type")?.split(";")[0], "application/json");
  assert.deepEqual(await response.json(), JSON.parse(readFileSync(path.join(values.dir, SITE_ASSOCIATION), "utf8")));
}
// Without a configured team the build has no association, and Apple's devices must be told so, not handed the page.
for (const file of ["brain/missing.bin", "assets/missing.js", ...(files.includes(SITE_ASSOCIATION) ? [] : [SITE_ASSOCIATION])]) {
  assert.equal((await fetch(new URL(file, base))).status, 404, file);
}
// A missing policy must never fall through to the game. Some hosts
// redirect the explicit index page to its containing directory.
const policyFile = "privacy/index.html";
const policy = files.includes(policyFile) ? readFileSync(path.join(values.dir, policyFile), "utf8") : null;
const published = await fetch(new URL("privacy/", base));
assert.equal(published.status, policy ? 200 : 404, "published privacy policy");
if (policy) assert.equal(await published.text(), policy);

console.log("· Support follows publication and never opens the game");
const helpFile = "support/index.html";
assert.equal(files.includes(helpFile), policy !== null, "support and privacy are published together");
const help = policy === null ? null : readFileSync(path.join(values.dir, helpFile), "utf8");
const acceptHtml = { Accept: "text/html,application/xhtml+xml,*/*;q=0.8" };
const bare = await fetch(new URL("support?from=site", base), { headers: acceptHtml, redirect: "manual" });
if (help === null) assert.equal(bare.status, 404, "support");
else {
  assert.ok([301, 308].includes(bare.status), "support redirects to its directory");
  assert.equal(new URL(bare.headers.get("location")!, bare.url).href, new URL("support/?from=site", base).href);
}
for (const route of ["support/", helpFile]) {
  const response = await fetch(new URL(route, base), { headers: acceptHtml });
  assert.equal(response.status, help === null ? 404 : 200, route);
  if (help !== null) {
    assert.match(response.headers.get("content-type") ?? "", /^text\/html\b/, route);
    assert.equal(response.headers.get("cache-control"), cacheControl(helpFile), route);
    assert.equal(await response.text(), help, route);
  }
}
assert.equal((await fetch(new URL("support/missing", base), { headers: acceptHtml, redirect: "manual" })).status, 404, "unknown support page");

const script = files.find((file) => /^assets\/index-.*\.js$/.test(file));
assert.ok(script);
const compressed = await fetch(new URL(script, base), { headers: { "Accept-Encoding": "gzip" } });
assert.equal(compressed.headers.get("content-encoding"), "gzip", "JavaScript is compressed");
await compressed.arrayBuffer();
for (const file of files.filter((file) => file.startsWith("brain/"))) {
  const ranged = await fetch(new URL(file, base), { headers: { Range: "bytes=10-19", "Accept-Encoding": "gzip" } });
  assert.equal(ranged.status, 206, file);
  assert.match(ranged.headers.get("content-range") ?? "", /^bytes 10-19\/\d+$/);
  assert.equal(ranged.headers.get("content-encoding"), null);
  assert.deepEqual(Buffer.from(await ranged.arrayBuffer()), readFileSync(path.join(values.dir, file)).subarray(10, 20), file);
}

const browser = await chromium.launch({ executablePath: fullChromiumPath(), args: gpuFlags() });
try {
  const context = await browser.newContext(contextFor({ url: base.href }));
  const page = await context.newPage();
  const errors: string[] = [];
  const elsewhere: string[] = [];
  page.on("pageerror", (error) => errors.push(error.message));
  context.on("request", (request) => {
    if (!request.url().startsWith(base.origin + "/") && !/^(data|blob):/.test(request.url())) elsewhere.push(request.url());
  });
  const cdp = await context.newCDPSession(page);
  await cdp.send("Network.enable");
  await cdp.send("Network.emulateNetworkConditions", { offline: false, latency: 80, downloadThroughput: 2_500_000, uploadThroughput: 500_000 });
  console.log("· First visit: real brain download with increasing progress");
  await page.goto(base.href);
  await waitFor(page, "brain=loading,phase=download,received>0", 30_000);
  const progress = await page.evaluateHandle(() => {
    const canvas = document.getElementById("game")!;
    const samples = new Set<number>();
    const record = () => {
      if (canvas.dataset.phase === "download") samples.add(Number(canvas.dataset.received));
    };
    const watch = new MutationObserver(record);
    watch.observe(canvas, { attributes: true, attributeFilter: ["data-received"] });
    record();
    return { samples, watch };
  });
  const first = await waitFor(page, "brain=running,screen=play", 120_000);
  const ticks = await progress.evaluate(({ samples, watch }) => { watch.disconnect(); return samples.size; });
  await progress.dispose();
  assert.ok(ticks >= 5, "progress advanced " + ticks + " times");
  assert.equal(first.from, "network");
  assert.equal(first.neurons, "166700");
  await page.evaluate(() => navigator.serviceWorker.ready.then(() => true));
  console.log("· Second visit: offline page and brain from caches");
  await cdp.send("Network.emulateNetworkConditions", { offline: false, latency: 0, downloadThroughput: -1, uploadThroughput: -1 });
  await context.setOffline(true);
  await page.reload();
  const second = await waitFor(page, "brain=running,screen=play", 60_000);
  assert.equal(second.from, "cache");
  assert.equal(second.neurons, "166700");
  const offlinePolicy = await page.evaluate(async () => {
    const reply = await fetch("privacy/");
    return reply.ok ? reply.text() : reply.status;
  });
  assert.equal(offlinePolicy, policy ?? 404, "offline privacy policy");
  assert.deepEqual(errors, [], "page errors");
  assert.deepEqual(elsewhere, [], "requests outside the site");
  console.log(`passed (${files.length} files, ${brains.length} connectome parts)`);
} finally {
  await browser.close();
}
