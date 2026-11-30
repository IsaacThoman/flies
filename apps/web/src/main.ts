// Boots the game: the screen, what the player holds, the brain and the frame
// loop. In a browser also the page's lifecycle (page.ts) and the frame rate
// this device can afford (quality.ts); if it can't draw at all, it says so.

import { accessibilityEnabled, browserAccessibility, VOICE_OVER_EVENT } from "./accessibility/browser.ts";
import { AT_ROOT_PROPERTY } from "@fly/contracts";
import type { NativeThermal } from "@fly/contracts";
import { HitMap } from "@fly/ui";
import { Display } from "./display.ts";
import { createBrains } from "./brain/create.ts";
import { Game } from "./game.ts";
import type { Inputs } from "./game.ts";
import type { LessonKind } from "./lessons/catalog.ts";
import { Devices, Gamepads, Keyboard, Pointers, Remote, initialDevice } from "./input.ts";
import { saveStore } from "./save-store.ts";
import { Page } from "./page.ts";
import { Quality, Warmth } from "./quality.ts";
import { loadingLayout } from "./ui/layout.ts";
import { loadFonts } from "./ui/fonts.ts";
import { Gallery } from "./ui/gallery.ts";
import { drawFailure } from "./ui/loading.ts";
import { drawWordmark } from "./ui/wordmark.ts";

let canvas = document.getElementById("game") as HTMLCanvasElement;
if (canvas.dataset.boot) {
  const screen = document.createElement("canvas");
  screen.id = "game";
  screen.width = canvas.width;
  screen.height = canvas.height;
  canvas.replaceWith(screen);
  canvas = screen;
}
// The Apple TV host: the remote is all there is, and the screen never changes.
const native = !!(globalThis as { __native?: unknown }).__native;
const display = new Display(native);
const devices = new Devices(initialDevice(native, display.frame.coarse));
// With the accessible controls on, Tab moves focus into them rather than opening the Ring.
const remote = new Remote(window, undefined, devices, native ? "remote" : "keys");
const inputs: Inputs = { devices };
if (!native) {
  const pointers = new Pointers(() => canvas.getBoundingClientRect(), undefined, devices);
  pointers.attach(canvas);
  inputs.pointers = pointers;
  inputs.keyboard = new Keyboard(window, remote, devices);
  inputs.pads = new Gamepads(remote, devices, () => navigator.getGamepads?.() ?? [], window);
}
(window as unknown as Record<string, unknown>)[AT_ROOT_PROPERTY] = true;

function start() {
  const query = new URLSearchParams(location.search);
  const showGallery = query.get("ui") === "gallery";
  let game: Game | null = null;
  try {
    game = new Game(canvas, remote, createBrains(), display, showGallery ? { devices } : inputs);
  } catch (error) {
    if (native) throw error;
    cannotDraw(error);
  }

  if (game) {
    (globalThis as { __fly?: Game }).__fly = game;
    // For developers and reviewers only: every component of the kit, over the game.
    const gallery = showGallery ? new Gallery(game.ui, display, canvas, !!inputs.pointers) : null;
    if (gallery) {
      game.cards = gallery;
      const sky = query.get("sky");
      if (sky === "night" || sky === "noon") {
        game.hands.setKind("light", sky);
        game.stage.setTime(sky);
      }
    }
    // For measuring a lesson on a device nothing can script (the Apple TV, docs/apple-tv.md): `?lesson=banana:sweet` starts one as soon as the brain wakes, unlocked or not.
    const lesson = /^([a-z ]+):(sweet|fright)$/.exec(query.get("lesson") ?? "");
    if (lesson) {
      const wake = setInterval(() => {
        if (game!.brain.status !== "running") return;
        clearInterval(wake);
        game!.lessons.start(lesson[1], lesson[2] as LessonKind);
      }, 250);
    }
    let page: Page | null = null;
    // A host that says how hot the device is: the game holds to what it can sustain.
    const thermal = (globalThis as { __native?: { thermalState?: NativeThermal } }).__native?.thermalState;
    // The gallery is a fixed load for measuring the UI layer: its frame rate isn't traded for warmth.
    if (thermal && !gallery) game.warmth = new Warmth(() => thermal(), saveStore.legacy);
    if (!native) {
      game.quality = new Quality(saveStore.legacy, (globalThis as { __quality?: number }).__quality ?? null);
      game.applySettings(false);
      page = new Page(game, canvas);
      let disconnectAccess: (() => void) | undefined;
      const connectAccess = () => {
        const enabled = accessibilityEnabled(location.search);
        remote.leaveKey("Tab", enabled);
        if (enabled) {
          disconnectAccess ??= browserAccessibility(game);
        } else if (disconnectAccess) {
          disconnectAccess();
          disconnectAccess = undefined;
        }
      };
      connectAccess();
      window.addEventListener(VOICE_OVER_EVENT, connectAccess);
      Page.keepForOffline();
    } else {
      // The host stops frames in the background and says so: a room hears at once that the fly is
      // away, and coming back the line to it is opened again at once.
      let hiddenAt = 0;
      document.addEventListener("visibilitychange", () => {
        if (document.hidden) {
          hiddenAt ||= Date.now();
          game.sleep();
        } else if (hiddenAt) {
          const away = Date.now() - hiddenAt;
          hiddenAt = 0;
          game.wake(away);
        }
      });
    }
    let last = performance.now();
    // How often the display offers a frame (ms, smoothed), and when the next one the game draws is due.
    let offeredEvery = 1000 / 60;
    let offered = -1;
    let due = 0;
    const frame = (now: number) => {
      requestAnimationFrame(frame);
      // Browsers stop frames for a hidden tab, but not all of them always (an occluded window, a headless one): the fly's life stops anyway.
      if (page?.asleep) {
        offered = -1;
        return;
      }
      if (offered >= 0) offeredEvery += (Math.min(100, now - offered) - offeredEvery) * 0.1;
      offered = now;
      const every = 1000 / game.fps;
      // Only a display well over the game's rate is held back (120 Hz, or 60 Hz when the game wants 40 or 30): one
      // just over it would otherwise lose a frame every few seconds, a judder in every pan.
      if (every > offeredEvery * 1.33) {
        if (now < due - offeredEvery / 2) return;
        due = Math.max(due + every, now);
      }
      page?.update();
      const dt = Math.min(Math.max(0, (now - last) / 1000), 0.1);
      last = now;
      // The gallery takes the remote, the keys and a pointer itself.
      if (gallery) {
        inputs.pads?.poll(dt, now, true);
        gallery.input(remote.presses, inputs.pointers?.gestures);
        remote.endFrame();
        inputs.pointers?.endFrame();
        inputs.keyboard?.endFrame();
      }
      game.frame(dt, now);
      if (native && gallery?.modalOpen) (window as unknown as Record<string, unknown>)[AT_ROOT_PROPERTY] = false;
    };
    requestAnimationFrame(frame);
  }
}

// The interface's type first (ui/fonts.ts); a face arriving late has every card drawn again in it.
const fonts = loadFonts(() => {
  const game = (globalThis as { __fly?: Game }).__fly;
  if (!game) return;
  for (const image of game.ui.atlas.images) image.dirty = true;
  game.overlay.dirty = true;
});
void Promise.all([fonts, saveStore.native ? saveStore.open() : null]).then(start);

/** No WebGL 2 (or it couldn't start): the failure, drawn in 2D on the same canvas at the screen's shape, and a reload to try again. */
function cannotDraw(error: unknown) {
  console.error(error);
  const g = canvas.getContext("2d");
  if (canvas.dataset) {
    canvas.dataset.screen = "loading";
    canvas.dataset.brain = "failed";
    canvas.dataset.failure = "webgl";
  }
  if (!g) return;
  const hits = new HitMap();
  const draw = () => {
    display.update();
    const frame = display.frame;
    if (canvas.width !== frame.width || canvas.height !== frame.height) {
      canvas.width = frame.width;
      canvas.height = frame.height;
    }
    g.setTransform(1, 0, 0, 1, 0, 0);
    const sky = g.createLinearGradient(0, 0, 0, frame.height);
    sky.addColorStop(0, "#5aa9ec");
    sky.addColorStop(1, "#cfeaff");
    g.fillStyle = sky;
    g.fillRect(0, 0, frame.width, frame.height);
    g.setTransform(frame.width / frame.design.width, 0, 0, frame.height / frame.design.height, 0, 0);
    const layout = loadingLayout(frame);
    drawWordmark(g, layout.wordmark.x, layout.wordmark.y, layout.wordmark.size);
    hits.begin("loading");
    drawFailure(g, "webgl", "", null, layout, hits);
    requestAnimationFrame(draw);
  };
  draw();
  // Anything at all tries again: there is nothing else to do here.
  const retry = (event: Event) => {
    if (event instanceof KeyboardEvent && event.key !== "Enter") return;
    location.reload();
  };
  window.addEventListener("keydown", retry);
  canvas.addEventListener("pointerup", retry);
}
