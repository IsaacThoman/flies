// Records the first minute of a fresh profile, as a player would live it, for
// looking at: from black to the first meal and a moment after. Real time, not
// game time sped up: the clip is the pace a player sees.
//
//   node scripts/arrivalClip.ts --out /tmp/arrival [--url http://…/] [--device "iPhone 15"] [--landscape] [--size 1280x720] [--input keys|mouse|touch|remote] [--name Bean] [--throttle <bytes/s>]
//
// --throttle downloads at that speed (the brain then takes a while: the arrival waits for it after the name).

import { spawnSync } from "node:child_process";
import { mkdir, rm, writeFile } from "node:fs/promises";
import path from "node:path";
import { parseArgs } from "node:util";
import { chromium } from "playwright";
import { Fingers, canvasPoint, chromiumPath, contextFor, gameUp, gpuFlags, readState, screenOf, startServer, stopServer, swipe, targetOf, waitFor } from "./play.ts";
import type { Pt } from "./play.ts";

const { values } = parseArgs({ options: { url: { type: "string" }, out: { type: "string" }, device: { type: "string" }, landscape: { type: "boolean" }, size: { type: "string" }, input: { type: "string" }, name: { type: "string" }, throttle: { type: "string" } } });
if (!values.out) throw new Error("Pass --out");
const out = path.resolve(values.out);
await mkdir(out, { recursive: true });
const started = values.url ? null : await startServer();
const url = values.url ?? started!.url;
const [width, height] = (values.size ?? "1280x720").split("x").map(Number);
const input = values.input ?? (values.device ? "touch" : "keys");
const browser = await chromium.launch({ executablePath: chromiumPath(), args: gpuFlags() });
try {
  const options = contextFor({ url, width, height, device: values.device, landscape: values.landscape, arrival: true });
  const viewport = options.viewport!;
  const context = await browser.newContext(options);
  if (input === "remote") await context.addInitScript(() => { (globalThis as unknown as { __native: object }).__native = {}; });
  const page = await context.newPage();
  // Every frame the page shows, as it shows it, with when: a CDP screencast (recordVideo misses frames of a GPU canvas).
  const frames: { at: number; data: Buffer }[] = [];
  const cdp = await context.newCDPSession(page);
  cdp.on("Page.screencastFrame", (f) => {
    frames.push({ at: f.metadata.timestamp ?? Date.now() / 1000, data: Buffer.from(f.data, "base64") });
    void cdp.send("Page.screencastFrameAck", { sessionId: f.sessionId }).catch(() => {});
  });
  if (values.throttle) {
    await cdp.send("Network.enable");
    await cdp.send("Network.emulateNetworkConditions", { offline: false, latency: 150, downloadThroughput: Number(values.throttle), uploadThroughput: Number(values.throttle) });
  }
  await cdp.send("Page.startScreencast", { format: "jpeg", quality: 88, maxWidth: viewport.width * (options.deviceScaleFactor ?? 1), maxHeight: viewport.height * (options.deviceScaleFactor ?? 1), everyNthFrame: 1 });
  const began = Date.now();
  page.on("framenavigated", (frame) => { if (frame === page.mainFrame()) console.error(`${((Date.now() - began) / 1000).toFixed(1)}s navigated ${frame.url()}`); });
  page.on("console", (m) => { if (m.type() === "error" || m.type() === "warning") console.error(`console ${m.type()}: ${m.text()}`); });
  page.on("pageerror", (e) => console.error(`pageerror: ${e.message}`));
  await page.goto(url);
  await gameUp(page);
  const fingers = await Fingers.on(page);
  const tap = async (p: Pt) => {
    if (input === "touch") await fingers.tap(p);
    else {
      const c = await canvasPoint(page, p);
      await page.mouse.click(c.x, c.y);
    }
  };
  const step = async (what: string) => console.error(`${((Date.now() - began) / 1000).toFixed(1)}s ${what}`, JSON.stringify((({ screen, arrival, nameCard, ringOpen, activity, eaten, brain }) => ({ screen, arrival, nameCard, ringOpen, activity, eaten, brain }))(await readState(page))));
  const press = async (kind: string) => (input === "keys" || input === "remote" ? page.keyboard.press("Enter") : tap(await targetOf(page, kind)));
  if (input === "remote") await swipe(page, [0, 0], [0.02, 0.01]);
  await waitFor(page, "nameCard=open", 60_000);
  await step('nameCard=open');
  await page.waitForTimeout(1400);
  if (values.name) {
    if (input === "keys" || input === "remote") {
      await page.keyboard.press("ArrowLeft");
      await page.keyboard.press("Enter");
    } else await tap(await targetOf(page, "kit:name-type"));
    await waitFor(page, "nameCard=typing");
    await page.keyboard.press("ControlOrMeta+A");
    await page.keyboard.type(values.name, { delay: 120 });
    await page.keyboard.press("Enter");
    await waitFor(page, "nameCard=open");
    await page.waitForTimeout(600);
  }
  await step("keep");
  await press("kit:name-keep");
  await waitFor(page, "ringOpen=true", 120_000);
  await step('ringOpen=true');
  await page.waitForTimeout(1200);
  await step("sugar");
  await press("kit:slot-food");
  // The brain decides when it eats: if the fly wanders off, the button shows at the hand again, and a player presses it.
  for (;;) {
    const now = await waitFor(page, "arrival~^(fed|meal)$", 120_000);
    if (now.arrival === "fed") break;
    if (now.hint && now.hint !== "") {
      if (input === "keys" || input === "remote") await page.keyboard.press("Enter");
      else await tap(await screenOf(page, "hand"));
      await step("again");
      await page.waitForTimeout(1500);
    } else await page.waitForTimeout(250);
    if (Date.now() - began > 150_000) throw new Error("no meal");
  }
  await step('arrival=fed');
  const fed = (Date.now() - began) / 1000;
  await waitFor(page, "arrival=", 60_000);
  await step('arrival=');
  await page.waitForTimeout(5000);
  console.log(JSON.stringify({ fedAfter: fed, state: (({ flyName, notebookLatest, hint }) => ({ flyName, notebookLatest, hint }))(await readState(page)) }));
  await cdp.send("Page.stopScreencast");
  await context.close();
  const dir = path.join(out, "frames");
  await rm(dir, { recursive: true, force: true });
  await mkdir(dir);
  // Each frame held until the next: the clip runs at the pace it was played.
  let list = "ffconcat version 1.0\n";
  for (let i = 0; i < frames.length; i++) {
    const file = `${String(i).padStart(5, "0")}.jpg`;
    await writeFile(path.join(dir, file), frames[i].data);
    const next = frames[i + 1]?.at ?? frames[i].at + 0.5;
    list += `file ${file}\nduration ${Math.max(0.001, next - frames[i].at).toFixed(4)}\n`;
  }
  await writeFile(path.join(dir, "list.txt"), list);
  const made = spawnSync("ffmpeg", ["-loglevel", "error", "-y", "-f", "concat", "-i", path.join(dir, "list.txt"), "-vf", "fps=30,scale=trunc(iw/2)*2:trunc(ih/2)*2", "-pix_fmt", "yuv420p", "-movflags", "+faststart", path.join(out, "arrival.mp4")], { stdio: "inherit" });
  if (made.status !== 0) throw new Error("ffmpeg failed");
  await rm(dir, { recursive: true, force: true });
} finally {
  await browser.close();
  if (started) await stopServer(started.server);
}
