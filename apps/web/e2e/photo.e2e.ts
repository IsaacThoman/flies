// The real brain chooses to eat sugar. The viewfinder takes the picture,
// offers that bite to the Notebook, and opens the same print in the Album.
//
//   node apps/web/e2e/photo.e2e.ts [--url http://localhost:5173/] [--shots dir]

import assert from "node:assert/strict";
import { mkdir } from "node:fs/promises";
import path from "node:path";
import { parseArgs } from "node:util";
import type { Page } from "playwright";
import { mouseDrag, openGame, readState, startServer, stopServer, swipe, waitFor, waitForGameTime } from "../../../scripts/play.ts";
import type { Game } from "../src/game.ts";
import { encodeJpeg, jpegDataUrl } from "../src/journal/jpeg.ts";
import { dropFood } from "./feeding.ts";
import { clickKit, pickSlot } from "./shell.ts";

const { values } = parseArgs({ options: { url: { type: "string" }, shots: { type: "string" } } });
const served = values.url ? null : await startServer();
const url = new URL(values.url ?? served!.url);
url.searchParams.set("alone", "");

async function shot(page: Page, name: string) {
  if (!values.shots) return;
  await mkdir(values.shots, { recursive: true });
  await waitForGameTime(page, 0.65);
  await page.screenshot({ path: path.join(values.shots, `${name}.png`) });
}

async function enterCamera(page: Page) {
  await page.keyboard.press("Tab");
  await waitFor(page, "ringOpen=true");
  // Point at the Camera slot as the TV remote does.
  await swipe(page, [0, 0], [-0.71, -0.71]);
  await waitFor(page, "focus=camera");
  await page.keyboard.press("Enter");
  await waitFor(page, "screen=photo,photoFocus=shutter,ringOpen=false");
}

/** Measure the viewfinder's framing and compare the saved JPEG to the same world frame. */
async function compareCapture(page: Page) {
  await page.exposeFunction("encodeWorldJpeg", (rgba: string, width: number, height: number, quality: number) =>
    jpegDataUrl(encodeJpeg(Buffer.from(rgba, "base64"), width, height, quality)));
  const measurement = await page.evaluate(async () => {
    const game = (globalThis as unknown as { __fly: Game }).__fly;
    const { stage, director, photos } = game;
    const fly = game.fly.model;
    const gl = stage.renderer.getContext();
    const { width, height, aspect } = stage.frame;

    function pixels() {
      const rgba = new Uint8Array(width * height * 4);
      gl.readPixels(0, 0, width, height, gl.RGBA, gl.UNSIGNED_BYTE, rgba);
      const canvas = document.createElement("canvas");
      canvas.width = width;
      canvas.height = height;
      const ctx = canvas.getContext("2d")!;
      const image = ctx.createImageData(width, height);
      for (let y = 0; y < height; y++) {
        const start = (height - y - 1) * width * 4;
        image.data.set(rgba.subarray(start, start + width * 4), y * width * 4);
      }
      ctx.putImageData(image, 0, 0);
      return canvas;
    }

    const original = photos.shoot;
    const sampled = new Promise<{ world: HTMLCanvasElement; background: HTMLCanvasElement; bounds: number[] }>((resolve) => {
      photos.shoot = function (...args) {
        if (!args[5]) return original.apply(this, args);
        photos.shoot = original;
        const camera = director.camera;
        const projected = fly.photoPose().bounds.map((point) => point.project(camera)).filter(({ z }) => Math.abs(z) <= 1);
        const x = projected.map((point) => (1 + point.x) / 2);
        const y = projected.map((point) => (1 - point.y) / 2);
        const bounds = [Math.min(...x), Math.max(...x), Math.min(...y), Math.max(...y)];
        const world = pixels();
        original.apply(this, args);
        // Render the same instant without the fly to isolate its pixels from the table.
        fly.object.visible = false;
        stage.render(camera, 0);
        const background = pixels();
        fly.object.visible = true;
        stage.render(camera, 0);
        resolve({ world, background, bounds });
      };
    });

    const saved = new Promise<Parameters<Parameters<typeof photos.onPhoto>[0]>[0]>((resolve) => {
      const stop = photos.onPhoto((entry) => { stop(); resolve(entry); });
    });
    let waiting = 0;
    const deadline = new Promise<never>((_, reject) => {
      const until = game.time + 8;
      let pressed = false;
      const tick = () => {
        if (game.time >= until) return reject(new Error("No shutter frame and JPEG within eight game seconds"));
        // A grounded fly gives the contrast mask a solid body to measure against the joint boxes.
        if (!pressed && photos.canSnap && game.life.body.onFeet) {
          pressed = true;
          for (const type of ["keydown", "keyup"]) window.dispatchEvent(new KeyboardEvent(type, { key: "Enter", code: "Enter" }));
        }
        waiting = requestAnimationFrame(tick);
      };
      tick();
    });
    const [{ world, background, bounds }, entry] = await Promise.race([Promise.all([sampled, saved] as const), deadline])
      .finally(() => cancelAnimationFrame(waiting));
    const url = await photos.journal!.picture(entry);
    const jpeg = new Image();
    jpeg.src = url!;
    await jpeg.decode();

    const frame = world.getContext("2d")!.getImageData(0, 0, width, height).data;
    const bare = background.getContext("2d")!.getImageData(0, 0, width, height).data;
    function mask(w: number, h: number) {
      const columns = new Uint16Array(w);
      const rows = new Uint16Array(h);
      for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
        const i = 4 * (y * w + x);
        const difference = Math.abs(bare[i] - frame[i]) + Math.abs(bare[i + 1] - frame[i + 1]) + Math.abs(bare[i + 2] - frame[i + 2]);
        if (difference >= 85) {
          columns[x]++;
          rows[y]++;
        }
      }
      // Trim the thinnest edges of the contrast mask.
      const extent = (bins: Uint16Array) => {
        const cutoff = bins.reduce((sum, n) => sum + n, 0) * 0.015;
        let low = 0, high = bins.length - 1;
        let left = 0, right = 0;
        while (low < high && left + bins[low] < cutoff) left += bins[low++];
        while (high > low && right + bins[high] < cutoff) right += bins[high--];
        return [low / bins.length, (high + 1) / bins.length];
      };
      return [...extent(columns), ...extent(rows)];
    }

    // Thin legs can cross the contrast cutoff after JPEG quantization. Encode
    // the independently read world frame to check the exact shutter image.
    const rgba = await new Promise<string>((resolve, reject) => {
      const reader = new FileReader();
      reader.onload = () => resolve((reader.result as string).split(",")[1]);
      reader.onerror = () => reject(reader.error);
      reader.readAsDataURL(new Blob([frame]));
    });
    const { encodeWorldJpeg } = globalThis as unknown as {
      encodeWorldJpeg(rgba: string, width: number, height: number, quality: number): Promise<string>;
    };
    const reference = await encodeWorldJpeg(rgba, width, height, photos.keeping.quality);
    return {
      view: mask(width, height), aspect, jpegAspect: jpeg.naturalWidth / jpeg.naturalHeight,
      fullSize: jpeg.naturalWidth === width && jpeg.naturalHeight === height, matches: url === reference,
      bounds, score: entry.assessment?.score.fill,
    };
  });
  assert.ok(Math.abs(measurement.jpegAspect - measurement.aspect) < 0.01, JSON.stringify(measurement));
  assert.ok(measurement.fullSize && measurement.matches, `the saved JPEG encodes the complete shutter frame: ${JSON.stringify(measurement)}`);
  const [left, right, top, bottom] = measurement.view;
  assert.ok(left > 0 && right < 1 && top > 0 && bottom < 1 && right - left > 0.15, JSON.stringify(measurement));
  const [boundLeft, boundRight, boundTop, boundBottom] = measurement.bounds;
  // The joint boxes enclose the mesh, including translucent wings and thin legs the contrast mask can miss.
  assert.ok(Math.max(boundLeft - left, right - boundRight, boundTop - top, bottom - boundBottom) < 0.025, JSON.stringify(measurement));
  const silhouette = Math.max(right - left, bottom - top);
  const span = Math.max(boundRight - boundLeft, boundBottom - boundTop);
  // A coarse upper bound still catches a badly oversized score for this grounded shot.
  assert.ok(span <= 2 * silhouette, `projected span exceeds twice the silhouette: ${JSON.stringify(measurement)}`);
  const fill = Math.min(1, span);
  assert.ok(Math.abs(measurement.score! - fill) < 0.00001, JSON.stringify(measurement));
  console.log("  JPEG matches the shutter frame, with fly bounds", measurement.view.map((n) => n.toFixed(3)));
}

/** Time an ordinary shutter key to a real bite without making the fly eat. */
function shutterOnBite(page: Page) {
  return page.evaluate(() => {
    const game = (globalThis as unknown as { __fly: Game }).__fly;
    const { director, life, photos } = game;
    const original = game.frame;
    const until = game.time + 8;
    let fired = false;
    const probe = globalThis as unknown as { __movedPhoto?: boolean; __forceProbeBite?: boolean };
    game.frame = function (...args) {
      if (this.time >= until || this.nav.current !== "photo") {
        director.pinned = null;
        this.frame = original;
      } else if (!fired && (probe.__movedPhoto ? probe.__forceProbeBite : life.sweetBite?.name.toLowerCase() === "sugar") && photos.state.startsWith("idle")) {
        // A close view from where the fly actually is keeps the bite legible.
        const { x, y, z } = life.body.position;
        const yaw = life.body.yaw + 1.4;
        director.pinned = { eye: { x: x + 9 * Math.sin(yaw), y: y + 4.8, z: z + 9 * Math.cos(yaw) }, target: { x, y: y + 0.8, z }, fov: 37 };
        fired = true;
        for (const type of ["keydown", "keyup"]) window.dispatchEvent(new KeyboardEvent(type, { key: "Enter", code: "Enter" }));
      }
      original.apply(this, args);
    };
  });
}

/** End on a save or let one drop have a bounded number of the fly's seconds. */
async function waitForPrint(page: Page) {
  const until = await page.evaluate(() => (globalThis as unknown as { __fly: Game }).__fly.time + 8);
  const result = await page.waitForFunction((until) => {
    const game = (globalThis as unknown as { __fly: Game }).__fly;
    const id = game.canvas.dataset.photoPrint;
    return id || game.time >= until ? { id: id ?? "" } : undefined;
  }, until, { timeout: 120_000 });
  try {
    return (await result.jsonValue())!.id;
  } finally {
    await result.dispose();
  }
}

let opened: Awaited<ReturnType<typeof openGame>> | undefined;
try {
  opened = await openGame({ url: url.href, steady: true });
  const { page, errors } = opened;
  await waitFor(page, "screen=play,brain=running,photos~^idle", 240_000);
  console.log("Camera opens from the Ring, then orbits and zooms");
  await enterCamera(page);
  const before = await readState(page);
  await swipe(page, [0, 0], [0.3, 0]);
  await waitFor(page, `yaw<${Number(before.yaw) - 0.1}`);
  const swiped = await readState(page);
  await mouseDrag(page, [0.55, 0.45], [0.4, 0.45]);
  const dragged = await waitFor(page, `yaw>${Number(swiped.yaw) + 0.1}`);
  await page.keyboard.press("ArrowUp");
  const nearer = await waitFor(page, `reach<${Number(dragged.reach) - 0.1}`);
  await page.mouse.wheel(0, 120);
  await waitFor(page, `reach>${Number(nearer.reach) + 0.1}`);
  for (let i = 0; i < 3; i++) await page.keyboard.press("ArrowUp");
  await waitForGameTime(page, 0.8);
  await shot(page, "photo-tv-viewfinder");
  await waitFor(page, "photos~^idle");
  await compareCapture(page);
  await page.keyboard.press("Escape");
  await waitFor(page, "screen=play");

  console.log("Taking a picture while the fly eats sugar");
  let id = "";
  for (let drop = 1; drop <= 8 && !id; drop++) {
    await pickSlot(page, "food");
    await waitFor(page, "tool=feed,variant=sugar");
    await page.evaluate(() => {
      const { hands, life } = (globalThis as unknown as { __fly: Game }).__fly;
      hands.release();
      const start = life.world.place.start;
      life.body.place(start.x, start.z, start.yaw, start.y);
    });
    await waitForGameTime(page, 1.5);
    await dropFood(page, () => page.keyboard.press("Enter"));
    await enterCamera(page);
    await page.evaluate(() => {
      const host = globalThis as unknown as { __fly: Game; __photoTrace?: unknown[] };
      if (host.__photoTrace) return;
      const trace = host.__photoTrace = [];
      const { __fly: game } = host;
      const mode = game.photoMode!;
      const surface = mode.surface;
      const record = (event: string, value?: unknown) => trace.push([game.time, event, value, surface.showingFocus, surface.focus.current?.id, mode.hasPrint]);
      const select = surface.focusOn;
      surface.focusOn = function (widget) {
        select.call(this, widget);
        record("focusOn", typeof widget === "string" ? widget : widget?.id);
      };
      const show = surface.showFocus;
      surface.showFocus = function (on) {
        if (this.showingFocus !== on) record("showFocus", on);
        show.call(this, on);
      };
      const press = mode.press;
      mode.press = function (button, repeat) {
        record("press", [button, repeat]);
        press.call(this, button, repeat);
      };
      const point = mode.point;
      mode.point = function (p) {
        if (p.type === "down" || p.type === "up") record("point", [p.type, p.hit?.id]);
        return point.call(this, p);
      };
      const update = mode.update;
      let last = "";
      mode.update = function (...args) {
        update.apply(this, args);
        const d = game.canvas.dataset;
        const key = [d.screen, d.photoFocus, d.photoReview, d.photoPrint, d.photoReady, d.photoOffer, d.device].join("|");
        if (last !== key) { last = key; record("state", key); }
      };
    });
    if (drop === 1) await page.evaluate(() => {
      const { journal } = (globalThis as unknown as { __fly: Game }).__fly;
      const add = journal!.add;
      journal!.add = async function (adding) {
        if (adding.kind === "photo") {
          this.add = add;
          await new Promise<void>((resolve) => Object.assign(globalThis, { __releasePreviousPhoto: resolve }));
        }
        return add.call(this, adding);
      };
    });
    if (drop === 2) await page.evaluate(() => {
      const probe = globalThis as unknown as { __movedPhoto?: boolean; __releasePreviousPhoto?: () => void };
      probe.__movedPhoto = !!probe.__releasePreviousPhoto;
      probe.__releasePreviousPhoto?.();
    });
    await shutterOnBite(page);
    const snapped = await waitForPrint(page);
    const state = await readState(page);
    console.log(`  drop ${drop}: ${snapped ? state.photoOffer || "no offer" : "no picture"}`);
    if (state.photoOffer === "meal:sugar") id = snapped;
    else {
      await page.keyboard.press("Escape");
      await waitFor(page, "screen=play");
    }
  }
  assert.ok(id, "eight drops of sugar with no photo offered for the meal");
  const assessment = await page.evaluate((id) => {
    const { journal } = (globalThis as unknown as { __fly: Game }).__fly;
    return journal?.entries.find((entry) => entry.id === id)?.assessment;
  }, id);
  assert.equal(assessment?.matches[0], "meal:sugar");
  assert.ok(assessment?.score.inFrame && assessment.score.stars >= 2);
  await waitFor(page, "photoReady=true,photoOffer=meal:sugar,photoNew=true");
  await page.keyboard.press("ArrowRight");
  await waitFor(page, "photoFocus=offer");
  await swipe(page, [0, 0], [0, 0.01]);
  await shot(page, "photo-tv-print");
  await page.keyboard.press("ArrowRight");
  await waitFor(page, "photoFocus=print");
  await page.evaluate(() => Object.assign(globalThis, { __forceProbeBite: true }));
  await waitForGameTime(page, 3.8);
  const pinnedReview = await readState(page);
  console.log("PHOTO TRACE", JSON.stringify(await page.evaluate(() => {
    const { __photoTrace, __movedPhoto } = globalThis as unknown as { __photoTrace: unknown[]; __movedPhoto: boolean };
    return { __photoTrace, __movedPhoto };
  })));
  assert.equal(pinnedReview.photoReview, "score", "the focused print stays enlarged");
  await page.keyboard.press("ArrowLeft");
  await waitFor(page, "photoFocus=offer");
  await page.keyboard.press("Enter");
  const saved = await page.waitForFunction(() => (globalThis as unknown as { __fly: Game }).__fly.notebook.state.grants["meal:sugar"]?.[4]);
  assert.deepEqual(await saved.jsonValue(), [id, assessment.score.stars]);
  await saved.dispose();
  const pinned = await page.evaluate(() => (globalThis as unknown as { __fly: Game }).__fly.notebook.state.photoSelections?.["meal:sugar"]?.[0]);
  assert.equal(pinned, id);

  console.log("The print opens in the Album and the Notebook shows the attached meal");
  await clickKit(page, "photo-print");
  await waitFor(page, `screen=album,albumPhoto=${id},journalShown=1`);
  await shot(page, "photo-tv-album");
  await clickKit(page, "album:link:0");
  await waitFor(page, "screen=notebook,notebookDetail=meal:sugar,notebookDetailState=photographed");
  await shot(page, "photo-tv-notebook");
  assert.deepEqual(errors, []);
  console.log("passed: Photo mode");
} finally {
  await opened?.browser.close();
  if (served) await stopServer(served.server);
}
