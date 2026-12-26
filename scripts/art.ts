// npm run tvos:art -- [--out <dir>] [--only <path prefix>]
// npm run tvos:art -- --postcards [--out <dir>]
// The print camera lives in apps/web/src/art.ts, outside the game build.
import type { ChildProcess } from "node:child_process";
import { mkdirSync, readdirSync, rmSync, writeFileSync } from "node:fs";
import path from "node:path";
import { parseArgs } from "node:util";
import { chromium } from "playwright";
import type { Browser } from "playwright";
import type { ArtPage, ArtShot } from "../apps/web/src/art.ts";
import { chromiumPath, gpuFlags, startServer, stopServer } from "./play.ts";

type Shot = Omit<ArtShot, "width" | "height">;

const ICON: Shot = {
  layer: "all", scene: "icon",
  camera: { side: 0.51, pitch: 0.53, roll: 0.08, span: 4.2, distance: 3.5, x: -0.024, y: 0.105 },
};
const TV_ICON: Shot = {
  ...ICON, camera: { side: 0.74, pitch: 0.39, span: 3.45, distance: 5.4, x: -0.055, y: 0.085 },
};
const TV_SIZES = [[1280, 768], [800, 480], [400, 240]];
const TV_LAYERS = [["1-ground", "ground"], ["2-fly", "fly"]] as const;

// The opening, before the Tray comes in. Leave the fly room to walk along the rule.
const LAUNCH: Shot = {
  layer: "all", scene: "opening",
  camera: { side: 1.21, pitch: 0.15, span: 4.32, distance: 8.5, x: 0.31, y: -0.04 },
};
const SHELF: Shot = {
  layer: "all", scene: "shelf",
  camera: { side: 1.12, pitch: 0.32, span: 3.6, distance: 10.5, x: 0.145, y: 0.11 },
};

export function artShots(only = "") {
  const jobs: { file: string; shot: ArtShot }[] = [];
  function add(file: string, shot: Shot, width: number, height = width) {
    if (file.startsWith(only)) jobs.push({ file, shot: { ...shot, width, height } });
  }
  add("ios/icon.png", ICON, 1024);
  add("ios/icon-dark.png", { ...ICON, scene: "dark" }, 1024);
  // Aspect fill takes a narrow strip out of the centre of the same square in either orientation.
  add("ios/launch.png", { ...LAUNCH, camera: { side: 1.09, pitch: 0.175, span: 9.65, distance: 10.8, x: -0.015, y: 0.02 } }, 2048);
  // A 16 mm square leaves room for the tall and wide crops in index.html.
  add("web/launch.jpg", { layer: "all", scene: "web", camera: { side: 1.21, pitch: 0.14, span: 16, distance: 11.1, x: 0.06, y: 0.12 } }, 896);
  add("web/icon-512.png", ICON, 512);
  add("web/icon-192.png", ICON, 192);
  add("web/apple-touch-icon.png", ICON, 180);
  add("web/icon-maskable-512.png", { ...ICON, camera: { ...ICON.camera, span: 5.6, x: -0.018, y: 0.079 } }, 512);
  add("web/favicon.png", { ...ICON, layer: "favicon", camera: { side: 0, pitch: 0.43, span: 3.5, distance: 2.85, x: 0, y: 0.16 } }, 64);
  // Keep both wingtips in a square link card as well as the full landscape one.
  add("web/preview.png", { ...SHELF, camera: { ...SHELF.camera, pitch: 0.37, distance: 11, span: 4.25, x: -0.04, y: 0.085 } }, 1200, 630);
  for (const [width, height] of TV_SIZES) {
    for (const [name, layer] of TV_LAYERS) add(`tv-icon/${width}x${height}/${name}.png`, { ...TV_ICON, layer }, width, height);
  }
  for (const scale of [1, 2]) {
    for (const [variant, width] of [["standard", 1920], ["wide", 2320]] as const) {
      add(`top-shelf/${variant}/top-shelf${scale === 2 ? "@2x" : ""}.png`, SHELF, width * scale, 720 * scale);
    }
    add(`splash/splash-${1920 * scale}x${1080 * scale}.png`, LAUNCH, 1920 * scale, 1080 * scale);
  }
  if (!jobs.length) throw new Error(`No app art matches --only ${only}`);
  return jobs;
}

async function main() {
  const { values } = parseArgs({ options: { postcards: { type: "boolean" }, out: { type: "string" }, only: { type: "string" } } });
  const out = values.out ? path.resolve(values.out) : path.join(import.meta.dirname, "..", values.postcards ? "apps/web/src/ui/postcards" : "assets");
  const jobs = values.postcards ? [] : artShots(values.only);
  let server: ChildProcess | undefined;
  let browser: Browser | undefined;
  let closing: Promise<void> | undefined;
  const cleanup = () => closing ??= (async () => {
    const stopped = server && stopServer(server);
    try { await browser?.close(); } finally { await stopped; }
  })();
  const interrupt = () => { void cleanup().finally(() => process.exit(130)); };
  const terminate = () => { void cleanup().finally(() => process.exit(143)); };
  process.once("SIGINT", interrupt);
  process.once("SIGTERM", terminate);
  try {
    const { url } = await startServer(owned => { server = owned; });
    browser = await chromium.launch({ executablePath: chromiumPath(), args: gpuFlags(), handleSIGINT: false, handleSIGTERM: false });
    const page = await browser.newPage({ timezoneId: "UTC" });
    if (values.postcards) await page.clock.setFixedTime(new Date("2026-07-04T10:09:25Z"));
    const errors: string[] = [];
    page.on("pageerror", error => errors.push(error.message));
    page.on("console", message => { if (message.type() === "error") errors.push(message.text()); });
    await page.goto(new URL("art.html", url).href);
    await page.waitForFunction(() => (globalThis as ArtPage).__art?.render !== undefined, null, { timeout: 60_000 });
    if (values.postcards) {
      const places = ["lab", "picnic", "windowsill", "restaurant"] as const;
      const selected = places.filter(id => !values.only || id.startsWith(values.only));
      if (!selected.length) throw new Error("No matching postcard");
      mkdirSync(out, { recursive: true });
      for (const id of selected) {
        const uri = await page.evaluate(id => (globalThis as ArtPage).__art.postcard(id), id);
        if (errors.length) throw new Error(errors.join("\n"));
        const target = path.join(out, id + ".jpg");
        writeFileSync(target, Buffer.from(uri.split(",")[1], "base64"));
        console.log(target);
      }
      return;
    }
    await page.addStyleTag({ content: "html,body{background:transparent!important}#art{display:none}#export{display:block}" });
    for (const { file, shot } of jobs) {
      const jpeg = await page.evaluate(shot => {
        const canvas = (globalThis as ArtPage).__art.render(shot);
        if (shot.scene === "web") return canvas.toDataURL("image/jpeg", 0.59);
        document.getElementById("export")?.remove();
        canvas.id = "export";
        document.body.appendChild(canvas);
      }, shot);
      // Opaque Chromium captures are RGB. Canvas PNGs retain an alpha channel.
      const alpha = shot.layer === "fly" || shot.layer === "favicon";
      const image = jpeg ? Buffer.from(jpeg.split(",")[1], "base64") : await page.locator("#export").screenshot({ omitBackground: alpha });
      if (errors.length) throw new Error(`${file}: ${errors.join("\n")}`);
      if (!jpeg && (image.readUInt32BE(16) !== shot.width || image.readUInt32BE(20) !== shot.height || image[25] !== (alpha ? 6 : 2))) {
        throw new Error(`${file}: unexpected dimensions or PNG colour type`);
      }
      const target = path.join(out, file);
      mkdirSync(path.dirname(target), { recursive: true });
      writeFileSync(target, image);
      console.log(`${file} ${shot.width}×${shot.height}`);
    }
    // The catalog discovers layers by filename. Only retire an old layer once the whole stack was written.
    for (const [width, height] of TV_SIZES) {
      const dir = `tv-icon/${width}x${height}`;
      const keep = jobs.filter(job => path.dirname(job.file) === dir).map(job => path.basename(job.file));
      if (keep.length !== TV_LAYERS.length) continue;
      for (const file of readdirSync(path.join(out, dir))) {
        if (/^\d+-.+\.png$/.test(file) && !keep.includes(file)) rmSync(path.join(out, dir, file));
      }
    }
  } finally {
    try { await cleanup(); } finally {
      process.off("SIGINT", interrupt);
      process.off("SIGTERM", terminate);
    }
  }
}

if (import.meta.main) await main();
