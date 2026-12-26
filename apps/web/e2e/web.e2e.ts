// Opens the built site as a visitor would: built into a scratch folder and
// served as plain files from a folder on a static host (scripts/serve.ts,
// docs/web.md), in a real GPU-rendered Chromium. The first load, on a slow
// connection that breaks off partway, fills the Trace by bytes received
// while the tools work, resumes where it broke, and runs the brain built as
// WebAssembly, served as application/wasm; `?brain=typescript` runs the
// TypeScript one from the same kept connectome; the second loads with the network off,
// from the service worker and the brain's cache; a tab hidden for a while
// (headless Chromium can't hide one, so the page is told it is) stops the
// fly's life and wakes without a jump; a lost graphics context
// comes back; the wallpaper holds the screen
// awake and lets go when hidden; and nothing is fetched from anywhere but the
// site itself.
//
//   npm run e2e                   (with play.e2e.ts)
//   node apps/web/e2e/web.e2e.ts [--slow-phone] [--shots <dir>]   (1.6 Mbps phone, screenshots of each stage)
//
// Needs the connectome (npm run brain:fetch) and a Playwright Chromium.

import assert from "node:assert/strict";
import { writeFileSync, readFileSync, readdirSync, mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { chromium } from "playwright";
import { build } from "vite";
import { Fingers, chromiumPath, contextFor, gpuFlags, holdSteady, readState, targetOf, waitFor, waitForGameTime } from "../../../scripts/play.ts";
import { serveSite } from "../../../scripts/serve.ts";
import { BRAIN_MODULE_CACHE } from "../src/brain/download.ts";
import type { Game } from "../src/game.ts";
import { PUBLIC_OWNER } from "../tests/privacy-fixture.ts";
import { LEVELS } from "../src/quality.ts";
import { focusPlate } from "./settings.ts";
import { openShelf, pickTool, shelfItems } from "./shell.ts";

const root = path.join(import.meta.dirname, "../../..");
const args = process.argv.slice(2);
const slowPhone = args.includes("--slow-phone");
const shots = args.includes("--shots") ? path.resolve(args[args.indexOf("--shots") + 1]) : null;
let currentStep = "startup";
const step = (name: string) => { currentStep = name; console.log(`· ${name}`); };
/** Where the first part of the brain is cut off the first time, bytes. */
const CUT_AT = 3_000_000;
type DownloadProbe = {
  __fly: Game;
  __captionAt?: number;
  __downloadProgress: Map<number, { label: string; fraction: number } | null>;
};

const out = mkdtempSync(path.join(tmpdir(), "fly-web-e2e-"));
const savedOwner = Object.fromEntries(Object.keys(PUBLIC_OWNER).map((field) => [field, process.env[field]]));
try {
  Object.assign(process.env, PUBLIC_OWNER);
  await build({ configFile: path.join(root, "vite.config.ts"), logLevel: "warn", build: { outDir: out, emptyOutDir: true } });
} finally {
  for (const [field, value] of Object.entries(savedOwner)) {
    if (value === undefined) delete process.env[field];
    else process.env[field] = value;
  }
}
const cards = readdirSync(path.join(out, "assets")).filter(file => /^(lab|picnic|windowsill|restaurant|greenhouse|kitchen)-.*\.jpg$/.test(file));
assert.equal(cards.length, 1, "the free build downloads only its own postcard");
assert.match(cards[0], /^lab-/);
let cuts = 0;
const site = await serveSite({ dir: out, base: "/some/folder/fly/", cut: (file) => (file.startsWith("brain/connectome.") && cuts++ === 0 ? CUT_AT : null) });
const browser = await chromium.launch({ executablePath: chromiumPath(), args: gpuFlags() });
const context = await browser.newContext(contextFor({ url: site.url, device: slowPhone ? "iPhone 15" : undefined }));
// Keep the full picture for captures. Recovery alone needs very few world pixels.
await holdSteady(context, shots ? 0 : LEVELS.length - 1);
const page = await context.newPage();
const errors: string[] = [];
const elsewhere: string[] = [];
page.on("pageerror", (error) => errors.push(error.message));
// The one broken download is this test's doing.
let brokenOff = 1;
page.on("console", (message) => {
  if (message.type() !== "error") return;
  if (message.text().includes("ERR_CONTENT_LENGTH_MISMATCH") && brokenOff-- > 0) return;
  errors.push(message.text());
});
context.on("request", (request) => {
  const url = request.url();
  if (!url.startsWith(new URL(site.url).origin) && !/^(data|blob):/.test(url)) elsewhere.push(url);
});
const shot = async (name: string) => {
  if (shots) await page.locator("#game").screenshot({ path: path.join(shots, `${name}.png`) });
};
const brainRequests = () => site.requests.filter((r) => r.path.includes("/brain/"));
const moduleTypes: string[] = [];
context.on("response", (response) => {
  if (response.url().endsWith(".wasm")) moduleTypes.push(response.headers()["content-type"] ?? "");
});
let failed = false;

try {
  step("first visit, on a slow connection: the brain's bytes are counted as they arrive");
  const cdp = await context.newCDPSession(page);
  // The headless shell defaults to "prompt", which wake locks treat as denied.
  // Without the page's context ID, CDP grants only the default browser context.
  const { targetInfo } = await cdp.send("Target.getTargetInfo");
  await cdp.send("Browser.setPermission", {
    permission: { name: "screen-wake-lock" }, setting: "granted",
    origin: new URL(site.url).origin, browserContextId: targetInfo.browserContextId,
  });
  await cdp.send("Network.enable");
  await cdp.send("Network.emulateNetworkConditions", { offline: false, latency: 80, downloadThroughput: slowPhone ? 200_000 : 1_500_000, uploadThroughput: 500_000 });
  const started = Date.now();
  await page.addInitScript(() => {
    const probe = globalThis as unknown as DownloadProbe;
    probe.__downloadProgress = new Map();
    // Even a single frame on a cached reload would be a flash between publications.
    const check = () => {
      const game = probe.__fly;
      if (game?.trace.currentLabel === "Loading brain") probe.__captionAt = game.time;
      else if (!game?.recorder.length) requestAnimationFrame(check);
    };
    document.addEventListener("DOMContentLoaded", () => {
      if (document.getElementById("game")) requestAnimationFrame(check);
    });
    // Observe publications rather than sampling wall time: a busy driver can miss many updates.
    new MutationObserver(() => {
      const data = document.getElementById("game")?.dataset;
      if (data?.phase !== "download" || !(Number(data.received) > 0)) return;
      const { trace, ui } = probe.__fly;
      const shown = data.screen === "play" && data.controls === "true" && !trace.root.culled;
      // During loading the only two strokes on the centre line are the
      // full track and the part already filled. Measure what was drawn.
      const [axis, fill] = ui.quads.filter((q) => q.parent === trace.root && !q.culled && q.h === 2);
      probe.__downloadProgress.set(Number(data.received), shown ? {
        label: trace.summary, fraction: axis && fill ? fill.w / axis.w : -1,
      } : null);
    }).observe(document, { subtree: true, attributes: true, attributeFilter: ["data-received"] });
  });
  await page.goto(site.url);
  await waitFor(page, "screen=play,edition=web,phase=download,received>0,controls=true,slot=sugar,place=lab,depth=2.00");
  console.log(`  playable after ${((Date.now() - started) / 1000).toFixed(1)} s`);
  await shot("0-start");
  const rewind = page.getByRole("button", { name: "Rewind", exact: true });
  const touch = await Fingers.on(page);
  const strip = await targetOf(page, "trace");
  await page.keyboard.press("Space");
  await touch.tap(strip);
  await touch.drag(strip, [strip[0] - 0.15, strip[1]]);
  await waitFor(page, "phase=download,traceLabel=Loading brain,rewind=false,food=0");
  assert.equal(await rewind.count(), 0);
  await page.getByText(/^Trace\. Loading brain, \d+ percent$/).waitFor();
  if (slowPhone && shots) await waitFor(page, "phase=download,brainDownload>30");
  await shot("1-downloading");
  await pickTool(page, "bitter");
  await page.keyboard.press("Enter");
  await waitFor(page, "phase=download,food=1,slot=bitter,traceEvents=0,traceLabel=Loading brain");
  assert.equal(await page.evaluate(() => (globalThis as unknown as DownloadProbe).__fly.recorder.length), 0);
  await shot("1-tool");
  await rewind.waitFor({ timeout: 120_000 });
  const awake = await waitFor(page, "brain=running,screen=play,slot=bitter");
  const captionAt = await page.evaluate(() => (globalThis as unknown as DownloadProbe).__captionAt);
  assert.ok(captionAt !== undefined && captionAt >= 1.5, `caption first appeared at ${captionAt} s`);
  const readings = await page.evaluate(() => [...(globalThis as unknown as DownloadProbe).__downloadProgress]);
  const seen = readings.map(([bytes]) => bytes);
  assert.ok(seen.length >= 5 && seen.every((bytes, i) => i === 0 || bytes > seen[i - 1]), `the bytes counted up (${seen.join(", ")})`);
  const total = Number(awake.total);
  let visible = 0;
  for (const [bytes, trace] of readings) {
    if (!trace) continue;
    visible++;
    assert.equal(trace.label, `Loading brain, ${Math.round(bytes / total * 100)} percent`, `Trace at ${bytes} of ${total} bytes`);
    assert.ok(Math.abs(trace.fraction - bytes / total) < 1e-6, `Trace filled ${trace.fraction} at ${bytes} of ${total} bytes`);
  }
  assert.ok(visible >= 2, "the Trace showed progress during play");
  assert.doesNotMatch(awake.trace, /^Loading brain/, "the live Trace takes over when the brain wakes");
  assert.notEqual(awake.traceLabel, "Loading brain");
  assert.equal(await page.evaluate(() => (globalThis as unknown as DownloadProbe).__fly.trace.events.tool), null, "the earlier drop was never recorded");
  console.log(`  ${(total / 1e6).toFixed(1)} MB, awake after ${((Date.now() - started) / 1000).toFixed(1)} s`);
  assert.equal(awake.controls, "true", "a slow download still leaves the live controls visible");
  assert.equal(awake.wallpaper, "false");
  assert.equal(awake.from, "network");
  assert.equal(awake.neurons, "166700");
  assert.equal(awake.brainEngine, "wasm", "the brain built as WebAssembly");
  assert.deepEqual(moduleTypes, ["application/wasm"]);
  assert.ok(total > 14_000_000, `the connectome and the module counted (${total} bytes)`);
  await shot("2-play");
  await page.keyboard.press("Enter");
  await page.waitForFunction(() => (globalThis as unknown as DownloadProbe).__fly.trace.events.tool !== null);
  await page.keyboard.press("Space");
  await waitFor(page, "rewind=true");
  await page.keyboard.press("Space");
  await waitFor(page, "rewind=false");

  step("the connection broke off partway, and the download carried on from there");
  const firstPart = brainRequests().find((r) => r.path.includes("/brain/connectome."))!.path;
  const first = brainRequests().filter((r) => r.path === firstPart);
  assert.equal(first.length, 2, "asked for again once");
  assert.equal(first[0].range, null);
  // From what had arrived: up to the cut, less what was still on its way when the connection went.
  const resumedAt = Number(/^bytes=(\d+)-$/.exec(first[1].range ?? "")?.[1]);
  assert.ok(resumedAt > CUT_AT / 2 && resumedAt <= CUT_AT, `resumed at ${first[1].range}`);

  step("second visit with the network off: the page from the service worker, the brain from the cache");
  await cdp.send("Network.emulateNetworkConditions", { offline: false, latency: 0, downloadThroughput: -1, uploadThroughput: -1 });
  await page.evaluate(() => navigator.serviceWorker.ready.then(() => true));
  const before = site.requests.length;
  await context.setOffline(true);
  const again = Date.now();
  await page.reload();
  const offline = await waitFor(page, "brain=running,screen=play", 60_000);
  console.log(`  awake after ${((Date.now() - again) / 1000).toFixed(1)} s`);
  assert.equal(offline.from, "cache");
  assert.equal(offline.brainEngine, "wasm");
  await rewind.waitFor();
  assert.equal(await page.evaluate(() => (globalThis as unknown as DownloadProbe).__captionAt), undefined, "no loading caption on a cache hit");
  await shot("2-cached");
  // The browser's own check for a new service worker escapes Playwright's offline switch; nothing of the page's may.
  const reached = site.requests.slice(before).filter((r) => !r.path.endsWith("/sw.js"));
  assert.deepEqual(reached.map((r) => r.path), [], "nothing reached the server");

  step("the configured privacy policy opens from About with the network off");
  await openShelf(page);
  await focusPlate(page, "about");
  await page.keyboard.press("Enter");
  await waitFor(page, "screen=about,focus=acknowledgements");
  await page.keyboard.press("ArrowRight");
  await waitFor(page, "focus=privacy");
  await page.keyboard.press("Enter");
  await waitFor(page, "screen=about,focus=back");
  const policy = await page.evaluate(() => {
    const about = (globalThis as unknown as { __fly: Game }).__fly.screens.about;
    return { title: about.accessName, body: about.accessBody };
  });
  assert.equal(policy.title, "Privacy policy");
  assert.ok(policy.body.includes(PUBLIC_OWNER.FLIES_OPERATOR_NAME));
  assert.ok(policy.body.includes(PUBLIC_OWNER.FLIES_CONTACT_EMAIL));
  assert.ok(policy.body.includes(PUBLIC_OWNER.FLIES_SUPPORT_URL));
  assert.ok(policy.body.includes(PUBLIC_OWNER.FLIES_MARKETING_URL));
  assert.ok(policy.body.includes("Apple’s CloudKit logs (https://developer.apple.com/icloud/logs/)"));
  assert.doesNotMatch(policy.body, /<a |&amp;/);
  await shot("3-policy");
  await page.keyboard.press("ArrowDown");
  await waitFor(page, "aboutScroll>0");
  await page.keyboard.press("Escape");
  await waitFor(page, "screen=about,focus=privacy");
  await page.keyboard.press("Escape");
  await waitFor(page, "screen=shelf,focus=about");
  await page.keyboard.press("Escape");
  await waitFor(page, "screen=play");

  step("offline ?brain=typescript runs the kept TypeScript brain, without the module");
  const asked = site.requests.length;
  await page.addInitScript(() => { Object.assign(globalThis, { __flyEdition: "rooms" }); });
  await page.goto(`${site.url}?brain=typescript`);
  const typescript = await waitFor(page, "brain=running,screen=play", 60_000);
  assert.equal(typescript.brainEngine, "typescript");
  assert.equal(typescript.edition, "web", "the private test override has no effect on a built site");
  assert.equal(typescript.from, "cache");
  // A service worker's earlier document revalidation can finish after the offline navigation.
  const fetchedCode = site.requests.slice(asked).filter((r) => r.path.includes("/brain/") || (r.path.endsWith(".js") && !r.path.endsWith("/sw.js")));
  assert.deepEqual(fetchedCode, [], "neither the fallback code nor brain data is fetched");

  step("an offline update without its new module runs the kept connectome until the next online load");
  assert.ok(await page.evaluate((name) => caches.delete(name), BRAIN_MODULE_CACHE));
  await cdp.send("Network.setCacheDisabled", { cacheDisabled: true });
  const beforeUpdate = brainRequests().length;
  await page.goto(site.url);
  const updated = await waitFor(page, "brain=running,screen=play", 60_000);
  assert.equal(updated.brainEngine, "typescript");
  assert.equal(updated.from, "cache");
  assert.equal(updated.total, typescript.total);
  assert.equal(updated.received, typescript.total);
  assert.equal(brainRequests().length, beforeUpdate);
  await context.setOffline(false);
  await page.reload();
  const online = await waitFor(page, "brain=running,screen=play,brainEngine=wasm", 60_000);
  assert.equal(online.total, awake.total);
  assert.equal(online.received, awake.total);
  assert.deepEqual(brainRequests().slice(beforeUpdate).map((r) => path.extname(r.path)), [".wasm"]);
  await cdp.send("Network.setCacheDisabled", { cacheDisabled: false });

  step("the web Shelf offers Lab bench alone, and only watching keeps the screen awake");
  await openShelf(page);
  const places = (await shelfItems(page)).filter((item) => item.id.startsWith("place:"));
  assert.deepEqual(places.map((item) => item.id), ["place:lab"]);
  await focusPlate(page, "delay");
  // The steady context starts at Never. The next choice is the shortest delay.
  await page.keyboard.press("Enter");
  await page.keyboard.press("Space");
  await waitFor(page, "screen=play,controls=true,wallpaper=false,wakeLock=none");
  await waitFor(page, "controls=false,wallpaper=false,wakeLock=none");
  await waitFor(page, "controls=false,wallpaper=true,wakeLock=held");

  step("hidden for a while: it sleeps, lets the screen go, and wakes without a jump");
  const hide = (hidden: boolean) =>
    page.evaluate((h) => {
      Object.defineProperty(document, "hidden", { configurable: true, get: () => h });
      Object.defineProperty(document, "visibilityState", { configurable: true, get: () => (h ? "hidden" : "visible") });
      document.dispatchEvent(new Event("visibilitychange"));
    }, hidden);
  const lived = () => page.evaluate(() => (globalThis as unknown as { __fly: { time: number; life: { time: number } } }).__fly.life.time);
  await hide(true);
  await waitFor(page, "hidden=true,wakeLock=none");
  const livedBefore = await lived();
  const jumped = await page.evaluate(async (before) => {
    Object.defineProperty(document, "hidden", { configurable: true, get: () => false });
    Object.defineProperty(document, "visibilityState", { configurable: true, get: () => "visible" });
    const now = Date.now;
    Date.now = () => now() + 6000;
    try { document.dispatchEvent(new Event("visibilitychange")); }
    finally { Date.now = now; }
    // Read in the first resumed frame, before protocol/driver delays can add normal awake time.
    await new Promise(requestAnimationFrame);
    return (globalThis as unknown as { __fly: { life: { time: number } } }).__fly.life.time - before;
  }, livedBefore);
  const back = await waitFor(page, "hidden=false,wallpaper=true,wakeLock=held");
  assert.equal(back.brain, "running", "a frozen page is not a stalled brain");
  assert.ok(jumped < 1.5, `the fly lived ${jumped.toFixed(2)} s across six seconds asleep`);
  await waitForGameTime(page, 2.5);
  assert.equal((await readState(page)).brain, "running");

  step("the graphics context is lost and comes back");
  await page.evaluate(() => {
    const gl = (document.getElementById("game") as HTMLCanvasElement).getContext("webgl2")!;
    const lose = gl.getExtension("WEBGL_lose_context")!;
    (globalThis as unknown as { __lose: WEBGL_lose_context }).__lose = lose;
    lose.loseContext();
  });
  await waitFor(page, "gl=lost");
  await page.evaluate(() => (globalThis as unknown as { __lose: WEBGL_lose_context }).__lose.restoreContext());
  await waitFor(page, "gl=ok,brain=running");
  const drawn = await waitFor(page, "gl=ok,brain=running,calls>5");
  assert.ok(Number(drawn.calls) > 5, `drawing again (${drawn.calls} draws)`);
  // Read in a frame callback after the game's, while what it drew is still in the canvas.
  const colours = await page.evaluate(async () => {
    const canvas = document.getElementById("game") as HTMLCanvasElement;
    const copy = document.createElement("canvas");
    copy.width = 64;
    copy.height = 48;
    const g = copy.getContext("2d")!;
    let most = 0;
    for (let tries = 0; tries < 6; tries++) {
      await new Promise((resolve) => requestAnimationFrame(resolve));
      g.drawImage(canvas, 0, 0, 64, 48);
      const data = g.getImageData(0, 0, 64, 48).data;
      const seen = new Set<number>();
      for (let i = 0; i < data.length; i += 4) seen.add((data[i] >> 4) * 256 + (data[i + 1] >> 4) * 16 + (data[i + 2] >> 4));
      most = Math.max(most, seen.size);
    }
    return most;
  });
  assert.ok(colours > 20, `a picture, not a blank (${colours} colours)`);
  await page.keyboard.press("Escape");
  await waitFor(page, "screen=play,wallpaper=false,controls=true,wakeLock=none");
  await pickTool(page, "feather");
  await shot("3-restored");

  step("away and back: the page comes back working, from the back-forward cache or afresh");
  await page.evaluate(() => ((globalThis as unknown as { __kept: boolean }).__kept = true));
  await page.goto("about:blank");
  await page.goBack();
  const returned = await waitFor(page, "brain=running", 60_000);
  const restored = await page.evaluate(() => (globalThis as unknown as { __kept?: boolean }).__kept === true);
  console.log(`  ${restored ? "restored from the back-forward cache" : "loaded afresh"}, on ${returned.screen}`);

  step("a first visit that loses the network says so, and wakes when it is back");
  const fresh = await browser.newContext(contextFor({ url: site.url }));
  await holdSteady(fresh, LEVELS.length - 1);
  const lonely = await fresh.newPage();
  lonely.on("pageerror", (error) => errors.push(error.message));
  await lonely.route("**/brain/**", (route) => route.abort("internetdisconnected"));
  await lonely.goto(site.url);
  await fresh.setOffline(true);
  await waitFor(lonely, "brain=failed,failure=offline", 30_000);
  if (shots) await lonely.locator("#game").screenshot({ path: path.join(shots, "4-offline.png") });
  await lonely.unroute("**/brain/**");
  await fresh.setOffline(false);
  await waitFor(lonely, "brain=running", 60_000);
  await fresh.close();

  step("a browser without WebGL 2 is told so, in the game's own look");
  const flat = await browser.newContext(contextFor({ url: site.url }));
  const blind = await flat.newPage();
  await blind.addInitScript(() => {
    const getContext = HTMLCanvasElement.prototype.getContext;
    HTMLCanvasElement.prototype.getContext = function (this: HTMLCanvasElement, type: string, ...rest: unknown[]) {
      return type === "webgl2" ? null : (getContext as (...a: unknown[]) => unknown).call(this, type, ...rest);
    } as typeof getContext;
  });
  await blind.goto(site.url);
  await waitFor(blind, "failure=webgl", 10_000);
  if (shots) await blind.locator("#game").screenshot({ path: path.join(shots, "5-no-webgl.png") });
  await flat.close();

  step("the privacy policy remains a policy when opened offline");
  await page.goto(new URL("privacy", site.url).href);
  assert.match(await page.locator("main").innerText(), /Privacy policy/);
  const policyFile = path.join(out, "privacy/index.html");
  writeFileSync(policyFile, readFileSync(policyFile, "utf8").replace("</main>", "<p>Policy revision fixture</p></main>"));
  await page.reload();
  assert.match(await page.locator("main").innerText(), /Policy revision fixture/);
  await context.setOffline(true);
  await page.reload();
  assert.match(await page.locator("main").innerText(), /Policy revision fixture/);
  assert.equal(await page.locator("canvas").count(), 0);
  await context.setOffline(false);

  step("nothing was asked of any other site");
  assert.deepEqual(elsewhere, []);
  assert.deepEqual(errors, [], "page errors");
  console.log("passed");
} catch (error) {
  failed = true;
  console.error(`failed (${currentStep}):`, error instanceof Error ? error.message : error);
  console.error("state:", JSON.stringify(await readState(page).catch(() => ({}))));
  if (errors.length) console.error("page errors:\n" + errors.join("\n"));
} finally {
  await browser.close();
  await site.close();
  rmSync(out, { recursive: true, force: true });
}
process.exit(failed ? 1 : 0);
