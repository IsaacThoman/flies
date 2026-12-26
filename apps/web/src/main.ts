// Boots the game: the screen, what the player holds, the brain and the frame
// loop. In a browser also the page's lifecycle (page.ts) and the frame rate
// this device can afford (quality.ts); if it can't draw at all, it says so.

import { accessibilityEnabled, browserAccessibility, VOICE_OVER_EVENT } from "./accessibility/browser.ts";
import { connectTvOSAccessibility } from "./accessibility/tvos.ts";
import { AT_ROOT_PROPERTY } from "@fly/contracts";
import type { NativeThermal } from "@fly/contracts";
import { HitMap } from "@fly/ui";
import { Display } from "./display.ts";
import { createBrains, prepareBrain, type Brains } from "./brain/create.ts";
import { Game } from "./game.ts";
import type { Inputs } from "./game.ts";
import { Devices, Gamepads, Keyboard, Pointers, Remote, initialDevice } from "./input.ts";
import { saveStore } from "./save-store.ts";
import { Page } from "./page.ts";
import { Quality, Warmth } from "./quality.ts";
import { loadingLayout } from "./ui/layout.ts";
import { loadFonts } from "./ui/fonts.ts";
import { Gallery } from "./ui/gallery.ts";
import { drawFailure } from "./ui/loading.ts";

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
// Leave Tab to the browser for assistive navigation.
const remote = new Remote(window, undefined, devices, native ? "remote" : "keys", ["Tab"]);
const inputs: Inputs = {
  devices,
  transfer: !native && typeof CompressionStream !== "undefined" && (location.protocol !== "fly:" || saveStore.native),
};
if (!native) {
  const pointers = new Pointers(() => canvas.getBoundingClientRect(), undefined, devices);
  pointers.attach(canvas);
  inputs.pointers = pointers;
  inputs.keyboard = new Keyboard(window, remote, devices);
  inputs.pads = new Gamepads(remote, devices, () => navigator.getGamepads?.() ?? [], window);
}
(window as unknown as Record<string, unknown>)[AT_ROOT_PROPERTY] = false;

async function start(ready: Promise<unknown>) {
  const query = new URLSearchParams(location.search);
  const harness = import.meta.env.DEV || import.meta.env.MODE === "instrument-test"
    ? (globalThis as { __flyEdition?: "full" | "rooms" }).__flyEdition : undefined;
  inputs.edition = native ? (query.get("soak") === "1" ? "full" : "tv")
    : location.protocol === "fly:" ? "full" : harness === "full" || harness === "rooms" ? harness : "web";
  const showGallery = (import.meta.env.DEV || import.meta.env.MODE === "instrument-test") && query.get("ui") === "gallery";
  let game: Game | null = null;
  let brains: Brains | undefined;
  const boot = native ? null : new AbortController();
  try {
    // Fetch while the fonts and save open, but let Game queue the saved memory
    // before the driver can act on even an already finished download.
    const source = boot ? prepareBrain(boot.signal) : undefined;
    await ready;
    brains = createBrains(source);
    game = new Game(canvas, remote, brains, display, showGallery ? { devices } : inputs);
  } catch (error) {
    boot?.abort();
    brains?.first.dispose();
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
      connectTvOSAccessibility(game);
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
void start(Promise.all([fonts, saveStore.native ? saveStore.open() : null]));

/** A failed WebGL context can still own the canvas. Give the retry control its own 2D surface. */
function cannotDraw(error: unknown) {
  console.error(error);
  const fallback = document.createElement("canvas");
  fallback.id = canvas.id;
  canvas.replaceWith(fallback);
  canvas = fallback;
  canvas.tabIndex = 0;
  canvas.setAttribute("role", "button");
  canvas.setAttribute("aria-label", "Graphics unavailable. Enable WebGL 2. Try again.");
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
    g.fillStyle = "#24262a";
    g.fillRect(0, 0, frame.width, frame.height);
    g.setTransform(frame.width / frame.design.width, 0, 0, frame.height / frame.design.height, 0, 0);
    const layout = loadingLayout(frame);
    hits.begin("loading");
    drawFailure(g, "webgl", "", null, layout, hits);
  };
  draw();
  window.addEventListener("resize", draw);
  const retry = (event: Event) => {
    if (event instanceof KeyboardEvent && event.key !== "Enter" && event.key !== " ") return;
    location.reload();
  };
  window.addEventListener("keydown", retry);
  canvas.addEventListener("click", retry);
}
