// npm run store:shots -- --out /tmp/flies --only iphone-6.9/02 --verify
// One fresh page per shot. With no --out, keep the release art outside the checkout.
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { parseArgs } from "node:util";
import { chromium } from "playwright";
import { build } from "vite";
import type { Browser, Page } from "playwright";
import { BRAIN, EYES, availablePlaces } from "../apps/web/src/instrument.ts";
import { placeInfo } from "../apps/web/src/places/catalog.ts";
import type { StoreApi, StoreShot } from "../apps/web/src/store-art.ts";
import { chromiumPath, gpuFlags } from "./play.ts";
import { serveSite } from "./serve.ts";

const devices = [
  { id: "iphone-6.9", edition: "full", width: 1320, height: 2868, scale: 3, top: 62, bottom: 34 },
  { id: "ipad-13", edition: "full", width: 2752, height: 2064, scale: 2, top: 24, bottom: 20 },
  { id: "tv-1080", edition: "tv", width: 1920, height: 1080, scale: 1, top: 0, bottom: 0 },
  { id: "tv-4k", edition: "tv", width: 3840, height: 2160, scale: 1, top: 0, bottom: 0 },
  { id: "web", edition: "web", width: 1920, height: 1080, scale: 1, top: 0, bottom: 0 },
] as const;
type Device = typeof devices[number];

const stories: readonly Omit<StoreShot, "edition">[] = [
  { story: "01-fly", place: "lab", depth: 2, hours: 12, tool: "sugar", orbit: { yaw: -0.73 } },
  { story: "02-inside", place: "picnic", depth: 3, hours: 20, tool: "air" },
  { story: "03-eyes", place: "windowsill", depth: EYES, hours: 8, tool: "bitter" },
  { story: "04-rewind", place: "lab", depth: 2, hours: 12, tool: "ball" },
  { story: "05-feather", place: "picnic", depth: 2.25, hours: 18, tool: "feather" },
  { story: "06-brain", place: "lab", depth: BRAIN, hours: 12, tool: "sugar", orbit: { yaw: -0.73 } },
  { story: "07-shelf", place: "picnic", depth: 0, hours: 11, tool: null },
  { story: "08-dusk", place: "restaurant", depth: 1, hours: 19, tool: null },
];

// Keep the wind in view alongside the iPad anatomy panel, and frame each
// closing shot in its own place. TV ring presses land on whole stops.
function compose(device: Device, story: typeof stories[number]): StoreShot {
  const { edition } = device;
  const place = edition === "web" ? "lab" : edition === "tv" && story.place === "restaurant" ? "windowsill" : story.place;
  if (!availablePlaces(edition).includes(place)) throw new Error(`${place} is unavailable in ${edition}`);
  const depth = edition === "tv" ? Math.round(story.depth) : story.depth;
  const shot = { ...story, place, depth, edition };
  const pad = device.id === "ipad-13";
  if (story.story === "03-eyes" && place === "windowsill" && !pad) return { ...shot, eyesAt: 186 };
  if (story.tool === "sugar" && pad) return { ...shot, orbit: { yaw: -0.56 } };
  if (story.tool === "feather" && edition === "tv") return { ...shot, orbit: { yaw: -0.43, pitch: -0.18 } };
  if (story.tool === "air" && place === "picnic") {
    const orbit = edition === "tv" ? { yaw: 2.06, pitch: 0.24 } : { yaw: pad ? 2.22 : 2.04, pitch: 0.08 };
    return { ...shot, hours: 21, orbit };
  }
  if (story.story === "08-dusk") {
    if (edition === "tv") return { ...shot, orbit: { yaw: 4.7, pitch: -0.15 } };
    if (edition === "web") return { ...shot, depth: 1.93, orbit: { yaw: 1.8, pitch: -0.14 } };
    if (pad) return { ...shot, depth: 1.94, hours: 20, orbit: { yaw: 4.61, pitch: -0.06 } };
    return { ...shot, depth: 1.97, orbit: { yaw: 4.79, pitch: -0.13 } };
  }
  return shot;
}

export function storeShots(only = "") {
  const shots: { name: string; device: Device; shot: StoreShot }[] = [];
  for (const device of devices) {
    const { edition } = device;
    // The free site has its own optional set. Keep it out of the App Store upload.
    if (edition === "web" && !only) continue;
    for (const story of stories) {
      const name = `${device.id}/${story.story}`;
      if (!name.startsWith(only)) continue;
      shots.push({ name, device, shot: compose(device, story) });
    }
  }
  if (!shots.length) throw new Error(`No store captures match --only ${only}`);
  return shots;
}

async function comparePixels(page: Page, previous: Buffer, png: Buffer) {
  return page.evaluate(async ({ a, b, width, height }) => {
    const pixels = async (data: string) => {
      const img = new Image();
      img.src = `data:image/png;base64,${data}`;
      await img.decode();
      const canvas = document.createElement("canvas");
      canvas.width = img.width;
      canvas.height = img.height;
      const g = canvas.getContext("2d")!;
      g.drawImage(img, 0, 0);
      return g.getImageData(0, 0, img.width, img.height).data;
    };
    const x = await pixels(a), y = await pixels(b);
    let changed = 0, max = 0, x0 = width, y0 = height, x1 = -1, y1 = -1;
    for (let i = 0; i < x.length; i += 4) {
      const delta = Math.max(Math.abs(x[i] - y[i]), Math.abs(x[i + 1] - y[i + 1]), Math.abs(x[i + 2] - y[i + 2]));
      if (!delta) continue;
      changed++;
      const column = (i / 4) % width, row = Math.floor(i / 4 / width);
      x0 = Math.min(x0, column);
      y0 = Math.min(y0, row);
      x1 = Math.max(x1, column);
      y1 = Math.max(y1, row);
      max = Math.max(max, delta);
    }
    return { changed, max, bounds: changed ? { x0, y0, x1, y1 } : null };
  }, { a: previous.toString("base64"), b: png.toString("base64"), width: png.readUInt32BE(16), height: png.readUInt32BE(20) });
}

async function capture(browser: Browser, url: string, entry: ReturnType<typeof storeShots>[number], verify: boolean) {
  const { name, device, shot } = entry;
  const { width, height, scale, top, bottom } = device;
  const mobile = device.edition === "full";
  let first: { png: Buffer; record: string } | undefined;
  for (let pass = 0; pass < (verify ? 2 : 1); pass++) {
    const page = await browser.newPage({
      viewport: { width: width / scale, height: height / scale }, deviceScaleFactor: scale,
      hasTouch: mobile, isMobile: mobile, timezoneId: "UTC",
    });
    const errors: string[] = [];
    page.on("pageerror", error => errors.push(error.message));
    try {
      // A clear morning in the generated forecast. The Shelf controls the light.
      await page.clock.setFixedTime(new Date("2026-06-22T08:00:00Z"));
      await page.goto(new URL("store.html", url).href);
      await page.waitForFunction(() => !!(globalThis as { __store?: StoreApi }).__store);
      const evidence = await page.evaluate(({ shot, top, bottom }) => {
        const api = (globalThis as unknown as { __store: StoreApi }).__store;
        return api.capture(shot, { top, bottom, left: 0, right: 0 });
      }, { shot, top, bottom });
      const png = await page.locator("#game").screenshot({ animations: "disabled" });
      if (errors.length) throw new Error(`${name}: ${errors.join("\n")}`);
      if (png.readUInt32BE(16) !== width || png.readUInt32BE(20) !== height || png[25] !== 2) throw new Error(`Invalid size or alpha channel: ${name}`);
      const record = JSON.stringify({ width, height, ...evidence }, null, 2) + "\n";
      if (!first) {
        first = { png, record };
      } else {
        if (record !== first.record) throw new Error(`Non-deterministic simulation: ${name}`);
        if (!png.equals(first.png)) {
          const difference = await comparePixels(page, first.png, png);
          // Glass and nerve fragments can round a few channel levels apart on the same GPU.
          if (difference.max > 3 || difference.changed > width * height * 0.0001) {
            // Keep failed pairs out of the upload set. Both pages disappear on exit.
            const dir = mkdtempSync(path.join(tmpdir(), "flies-render-diff-"));
            writeFileSync(path.join(dir, "first.png"), first.png);
            writeFileSync(path.join(dir, "second.png"), png);
            writeFileSync(path.join(dir, "record.json"), record);
            throw new Error(`Non-deterministic render: ${name} ${JSON.stringify(difference)}. Frames in ${dir}`);
          }
          console.log(name, "GPU rounding", difference);
        }
      }
    } finally { await page.close(); }
  }
  return first!;
}

async function main() {
  const { values } = parseArgs({ options: {
    out: { type: "string" }, only: { type: "string" }, verify: { type: "boolean" }, list: { type: "boolean" },
  } });
  const shots = storeShots(values.only);
  if (values.list) {
    for (const { name, device, shot } of shots) console.log(name, `${device.width}×${device.height}`, placeInfo(shot.place).name);
    return;
  }
  const out = values.out ? path.resolve(values.out) : mkdtempSync(path.join(tmpdir(), "flies-store-"));
  console.log("Store captures in", out);
  const dir = mkdtempSync(path.join(tmpdir(), "flies-capture-"));
  let site: Awaited<ReturnType<typeof serveSite>> | undefined;
  let browser: Browser | undefined;
  let closing: Promise<void> | undefined;
  const cleanup = () => closing ??= (async () => {
    try {
      await browser?.close();
    } finally {
      try { await site?.close(); } finally { rmSync(dir, { recursive: true, force: true }); }
    }
  })();
  const interrupt = () => { void cleanup().finally(() => process.exit(130)); };
  const terminate = () => { void cleanup().finally(() => process.exit(143)); };
  process.once("SIGINT", interrupt);
  process.once("SIGTERM", terminate);
  try {
    // Freeze the entire set at one build. A dev server can reload a half-taken
    // shot or silently switch revisions between devices during a long run.
    const root = path.resolve(import.meta.dirname, "../apps/web");
    await build({
      mode: "ios", logLevel: "error",
      build: {
        outDir: dir,
        rollupOptions: { input: [path.join(root, "index.html"), path.join(root, "store.html")] },
      },
    });
    site = await serveSite({ dir });
    const { url } = site;
    browser = await chromium.launch({ executablePath: chromiumPath(), args: gpuFlags(), handleSIGINT: false, handleSIGTERM: false });
    for (const entry of shots) {
      const target = path.join(out, entry.name);
      console.log(entry.name, placeInfo(entry.shot.place).name);
      const { png, record } = await capture(browser, url, entry, !!values.verify);
      mkdirSync(path.dirname(target), { recursive: true });
      writeFileSync(`${target}.json`, record);
      writeFileSync(`${target}.png`, png);
    }
  } finally {
    try { await cleanup(); } finally {
      process.off("SIGINT", interrupt);
      process.off("SIGTERM", terminate);
    }
  }
}

if (import.meta.main) await main();
