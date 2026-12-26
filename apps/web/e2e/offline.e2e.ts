// Two releases under one origin, with the policy published and withdrawn
// while the first worker is still installed. Run with npm run e2e -- offline.
import assert from "node:assert/strict";
import { createReadStream, existsSync, mkdtempSync, readFileSync, rmSync } from "node:fs";
import { createServer } from "node:http";
import type { AddressInfo } from "node:net";
import { tmpdir } from "node:os";
import path from "node:path";
import { chromium } from "playwright";
import { build } from "vite";
import { chromiumPath, gpuFlags, holdSteady, waitFor } from "../../../scripts/play.ts";
import { cacheControl, contentType } from "../../../scripts/serve.ts";
import type { Game } from "../src/game.ts";
import { LEVELS } from "../src/quality.ts";
import { PUBLIC_OWNER } from "../tests/privacy-fixture.ts";
import { focusPlate } from "./settings.ts";
import { openShelf } from "./shell.ts";

const out = mkdtempSync(path.join(tmpdir(), "flies-offline-"));
const release = (name: string) => build({
  configFile: path.resolve(import.meta.dirname, "../../../vite.config.ts"), logLevel: "warn",
  build: { outDir: path.join(out, name), emptyOutDir: true },
});

let policy = { status: 404, body: "Absent" };
let hold: ((send: () => void) => void) | undefined;
let reads = 0;
let upgraded = false;

async function replyLast(start: () => Promise<unknown>, whileHeld: () => Promise<void>) {
  const held = new Promise<() => void>((resolve) => { hold = resolve; });
  const delayed = start();
  const send = await Promise.race([held, delayed.then(() => assert.fail("expected a pending policy request"))]);
  try {
    await whileHeld();
  } finally {
    send();
    await delayed;
  }
}

const server = createServer((req, res) => {
  const { pathname } = new URL(req.url!, "http://localhost");
  if (pathname === "/preview/support") {
    res.writeHead(308, { Location: "/preview/support/" }).end();
    return;
  }
  if (pathname === "/preview/privacy/index.html") {
    res.writeHead(301, { Location: "/preview/privacy/" }).end();
    return;
  }
  if (pathname === "/fly/privacy" && policy.status === 302) {
    res.writeHead(302, { Location: policy.body }).end();
    return;
  }
  if (/^\/fly\/privacy(?:\/|\/index\.html)?$/.test(pathname)) {
    // Even a cacheable 200 must not mask a subsequent withdrawal.
    reads++;
    const { status, body } = policy;
    const send = () => res.writeHead(status, { "Content-Type": "text/html", "Cache-Control": "max-age=3600" }).end(body);
    if (hold) { hold(send); hold = undefined; }
    else send();
    return;
  }
  const file = pathname.endsWith("/") ? pathname + "index.html" : pathname;
  const full = path.join(out, upgraded ? file.replace(/^\/fly\//, "/preview/") : file);
  if (!existsSync(full)) return void res.writeHead(404).end("Missing");
  const asset = file.split("/").slice(2).join("/");
  // Even an overly generous host cache lifetime must not hide withdrawal.
  res.writeHead(200, { "Content-Type": contentType(file), "Cache-Control": asset === "support/index.html" ? "max-age=3600" : cacheControl(asset) });
  createReadStream(full).pipe(res);
});

try {
  process.env.FLIES_OPERATOR_NAME = "";
  await release("fly");
  assert.ok(!existsSync(path.join(out, "fly/privacy/index.html")));
  assert.ok(!existsSync(path.join(out, "fly/support/index.html")));
  Object.assign(process.env, PUBLIC_OWNER);
  await release("preview");
  const helpFile = path.join(out, "preview/support/index.html");
  const help = readFileSync(helpFile, "utf8");
  const published = readFileSync(path.join(out, "preview/privacy/index.html"), "utf8");
  const publication = { status: 200, body: published };
  const withdrawal = { status: 410, body: "Withdrawn" };
  const revised = { status: 200, body: published.replaceAll(PUBLIC_OWNER.FLIES_CONTACT_EMAIL, "new@example.test")
    .replace("</main>", "<p>New policy paragraph</p></main>") };
  await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
  const origin = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
  const browser = await chromium.launch({ executablePath: chromiumPath(), args: gpuFlags() });
  try {
    const context = await browser.newContext({ baseURL: origin });
    await holdSteady(context, LEVELS.length - 1);
    const page = await context.newPage();
    const install = async (scope: string) => {
      await page.goto(scope);
      await waitFor(page, "brain=running,brainEngine=wasm,from=network");
      assert.equal(await page.evaluate(async () => (await navigator.serviceWorker.ready).scope), origin + scope);
    };
    const cacheFor = (scope: string) => page.evaluate(async (scope) => {
      for (const cacheName of await caches.keys()) if (await caches.match(scope, { cacheName })) return cacheName;
      throw new Error(`No page cached for ${scope}`);
    }, scope);
    const navigate = async (url: string, status: number, tab = page) => {
      const response = await tab.goto(url);
      assert.ok(response && response.fromServiceWorker(), url);
      assert.equal(response.status(), status, url);
      assert.equal(await tab.locator("canvas").count(), 0, url);
      if (status === 200) assert.match(await tab.locator("main").innerText(), /Privacy policy/);
      else assert.doesNotMatch(await tab.content(), /Privacy policy/);
    };
    const support = async (url: string, expected?: string) => {
      const response = await page.goto(url);
      assert.equal(response?.status(), expected ? 200 : 404, url);
      assert.equal(await page.locator("canvas").count(), 0, url);
      if (expected) assert.equal(await response?.text(), expected, url);
    };

    console.log("· An installed release without a policy sees publication, outages and withdrawal");
    await install("/fly/");
    assert.equal(reads, 0, "an unconfigured release doesn't ask for a policy at launch");
    for (const route of ["support", "support/", "support/index.html"]) await support(`/fly/${route}`);
    await page.evaluate(async (published) => {
      const previous = await caches.open("fly-page-0123456789abcdef");
      await previous.put("/elsewhere/", new Response("still in use"));
      // A global CacheStorage.match would find this obsolete copy first.
      await previous.put("/fly/privacy/index.html", new Response(published));
    }, published);
    await navigate("/fly/privacy", 404);
    for (const status of [404, 410]) {
      policy = publication;
      await navigate("/fly/privacy", 200);
      await context.setOffline(true);
      await navigate("/fly/privacy/?offline", 200);
      await context.setOffline(false);
      policy = { status: 503, body: "Temporary outage" };
      await navigate("/fly/privacy/index.html", 200);
      policy = { status, body: "Withdrawn" };
      await navigate("/fly/privacy", status);
      await context.setOffline(true);
      await navigate("/fly/privacy/index.html", 404);
      await context.setOffline(false);
    }
    policy = { status: 200, body: readFileSync(path.join(out, "fly/index.html"), "utf8") };
    await navigate("/fly/privacy", 404);
    for (const destination of ["/fly/", "/preview/privacy/"]) {
      policy = { status: 302, body: destination };
      await navigate("/fly/privacy", 404);
    }

    console.log("· An older reply cannot undo a newer withdrawal or publication");
    const other = await context.newPage();
    for (const [older, newer] of [[publication, withdrawal], [withdrawal, publication], [publication, revised]]) {
      policy = older;
      await replyLast(() => other.goto("/fly/privacy/?slow"), async () => {
        policy = newer;
        await navigate("/fly/privacy", newer.status);
      });
      await context.setOffline(true);
      await navigate("/fly/privacy/index.html", newer.status === 200 ? 200 : 404);
      if (newer === revised) assert.match(await page.locator("main").innerText(), /New policy paragraph/);
      await context.setOffline(false);
    }

    console.log("· A second build leaves the first worker, both brain files and unrelated caches intact");
    const original = await cacheFor("/fly/");
    await install("/preview/");
    const preview = await cacheFor("/preview/");
    console.log("· Support uses the network even after installation, withdrawal or an outage");
    assert.equal(await page.evaluate(async () => !!(await caches.match("/preview/support/index.html"))), false, "help isn't precached");
    await support("/preview/support", help);
    assert.equal(page.url(), origin + "/preview/support/");
    const viewport = page.viewportSize()!;
    await page.setViewportSize({ width: 320, height: 568 });
    await page.addStyleTag({ content: "html { font-size: 200% }" });
    const wholeWord = await page.locator("h1").evaluate(title => {
      const word = document.createRange();
      word.selectNodeContents(title);
      word.setStart(title.firstChild!, "Flies ".length);
      return word.getClientRects().length === 1 && document.documentElement.scrollWidth <= innerWidth;
    });
    assert.ok(wholeWord, "the Trace leaves room for the full word support at twice the text size");
    await page.setViewportSize(viewport);
    await support("/preview/support/index.html", help);
    await support("/preview/support/missing");
    rmSync(helpFile);
    await support("/preview/support/index.html");
    await context.setOffline(true);
    const offline = await context.newPage();
    await assert.rejects(offline.goto("/preview/support/"), /net::ERR_(FAILED|INTERNET_DISCONNECTED)/);
    await offline.close();
    await navigate("/preview/privacy/", 200);
    assert.ok((await page.goto("/fly/"))?.fromServiceWorker());
    await waitFor(page, "brain=running,brainEngine=wasm,from=cache");
    assert.equal(await page.evaluate(async () => (await caches.match("/elsewhere/"))?.text()), "still in use");

    console.log("· A waiting upgrade cannot bring back a withdrawn policy or replace the preview's cache");
    await context.setOffline(false);
    policy = publication;
    upgraded = true;
    const waitForWorker = (state: "installed" | "activated") => page.evaluate(async (state) => {
      const registration = (await navigator.serviceWorker.getRegistration("/fly/"))!;
      if (state === "installed") await registration.update();
      const update = registration.installing ?? registration.waiting ?? registration.active!;
      while (update.state !== state) {
        if (update.state === "redundant" || update.state === "activated") throw new Error(`Expected ${state}, got ${update.state}`);
        await new Promise((resolve) => update.addEventListener("statechange", resolve, { once: true }));
      }
    }, state);
    await replyLast(() => waitForWorker("installed"), async () => {
      policy = withdrawal;
      await navigate("/fly/privacy", 410, other);
    });
    await other.close();
    await context.setOffline(true);
    await navigate("/fly/privacy/", 404);
    await context.setOffline(false);
    policy = publication;
    await navigate("/fly/privacy", 200);
    policy = withdrawal;
    await navigate("/fly/privacy", 410);
    await navigate("/preview/privacy/", 200);
    await waitForWorker("activated");
    assert.equal(await page.evaluate((name) => caches.has(name), original), false);
    await context.setOffline(true);
    await navigate("/fly/privacy/", 404);
    await navigate("/preview/privacy/", 200);
    assert.equal(await cacheFor("/preview/"), preview);
    assert.notEqual(await cacheFor("/fly/"), preview, "identical releases still have separate page caches");

    console.log("· About follows the policy for this install, including offline after withdrawal");
    const reader = await context.newPage();
    await reader.goto("/fly/");
    await waitFor(reader, "brain=running,from=cache");
    await openShelf(reader);
    await focusPlate(reader, "about");
    await reader.keyboard.press("Enter");
    await waitFor(reader, "screen=about,focus=acknowledgements");
    await reader.keyboard.press("ArrowRight");
    await waitFor(reader, "focus=privacy");
    const readPolicy = async () => {
      await reader.keyboard.press("Enter");
      await waitFor(reader, "screen=about,focus=back");
      return reader.evaluate(() => {
        const about = (globalThis as unknown as { __fly: Game }).__fly.screens.about;
        return about.accessBody;
      });
    };
    const withdrawn = await readPolicy();
    assert.ok(!withdrawn.includes(PUBLIC_OWNER.FLIES_OPERATOR_NAME));
    assert.ok(!withdrawn.includes(PUBLIC_OWNER.FLIES_CONTACT_EMAIL));
    assert.match(withdrawn, /no longer available/i);
    await reader.keyboard.press("Escape");
    await waitFor(reader, "screen=about,focus=privacy");
    await context.setOffline(false);
    policy = revised;
    await navigate("/fly/privacy/", 200);
    const before = reads;
    const revision = await readPolicy();
    assert.ok(revision.includes("new@example.test"));
    assert.ok(revision.includes("New policy paragraph"));
    assert.ok(!revision.includes(PUBLIC_OWNER.FLIES_CONTACT_EMAIL));
    assert.equal(reads, before, "reading the kept policy doesn't contact the host");
    policy = { status: 404, body: "Withdrawn" };
    await navigate("/fly/privacy", 404);
    await reader.waitForFunction((text) => {
      const about = (globalThis as unknown as { __fly: Game }).__fly.screens.about;
      return about.accessBody === text && document.getElementById("fly-access-body")?.textContent === text;
    }, withdrawn);
    await reader.close();
    console.log("passed");
  } finally {
    await browser.close();
  }
} finally {
  if (server.listening) await new Promise<void>((resolve) => server.close(() => resolve()));
  rmSync(out, { recursive: true, force: true });
}
