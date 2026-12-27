import assert from "node:assert/strict";
import { Kit, Surface, UiLayer } from "@fly/ui";
import { TV_FRAME, uiPageSize, uiPixelsFor } from "../src/display.ts";
import type { Frame } from "../src/display.ts";
import { availablePlaces } from "../src/instrument.ts";
import type { Edition } from "../src/instrument.ts";
import { benchMode } from "../src/nerves/panel.ts";
import { DEFAULT_SETTINGS } from "../src/settings.ts";
import type { SyncView } from "../src/ui/screens/sync.ts";
import type { Shell } from "../src/ui/screens/types.ts";
import { Fader } from "../src/ui/shell/fader.ts";
import type { KitScreen } from "../src/ui/shell/screen.ts";
import { ShelfScreen } from "../src/ui/shell/shelf.ts";
import type { ShelfOptions } from "../src/ui/shell/shelf.ts";
import { Tray } from "../src/ui/shell/tray.ts";
import { Trace } from "../src/ui/trace.ts";
import { Recorder } from "../src/why/recorder.ts";
import { blankCanvas } from "./canvas.ts";

export function kitRig(frame: Frame = TV_FRAME, canvas = blankCanvas) {
  const make = (width: number, height: number) => ({ width, height, getContext: () => canvas() });
  const layer = new UiLayer(make);
  const kit = new Kit(layer, make);
  const { width, height } = frame.design;
  const pixels = frame === TV_FRAME ? { width: 1280, height: 720 } : uiPixelsFor(frame, width * frame.unit, height * frame.unit, 2);
  const page = uiPageSize(pixels);
  layer.resize(width, height, pixels.width, pixels.height, page.width, page.height);
  const step = (update: (dt: number) => unknown, count = 60) => {
    for (let i = 0; i < count; i++) {
      update(1 / 60);
      layer.update(1 / 60);
    }
  };
  return { kit, layer, step };
}

export const codeReady: SyncView = {
  title: "Transfer code ready", icon: "share", canGoBack: true,
  detail: "Open the code or file on the other screen.",
  actions: [
    { id: "transfer-copy", label: "Copy code", icon: "share" },
    { id: "transfer-file", label: "Export file", icon: "save" },
    { id: "transfer-paste", label: "Paste code", icon: "pencil" },
    { id: "transfer-read", label: "Import file", icon: "save" },
  ],
};

export function screenRig(frame = TV_FRAME, host: Partial<Shell> = {}) {
  const { kit, layer, step: animate } = kitRig(frame);
  const shell = {
    shape: frame, glyphs: frame.coarse ? null : "remote",
    settings: { ...DEFAULT_SETTINGS }, here: DEFAULT_SETTINGS.place,
    life: { hunger: { level: 0.5 }, rhythm: null },
    smellMemory: () => null, weatherAttribution: () => null, weatherOutside: false,
    open() {}, back() {}, applySettings() {}, ...host,
  } as Shell;

  function step(screen: KitScreen, count = 1) {
    animate((dt) => screen.update(dt), count);
  }

  function open(screen: KitScreen) {
    screen.layout(frame);
    screen.show();
    screen.surface.showFocus(!!shell.glyphs);
    screen.enter();
    step(screen, 60);
  }

  function shelf(edition: Edition = "full", options: Partial<ShelfOptions> = {}) {
    const screen = new ShelfScreen(shell, kit, {
      places: availablePlaces(edition), getNight: () => false,
      getLight: () => null, setLight() {}, choose() {}, ...options,
    });
    open(screen);
    return screen;
  }

  function point(screen: KitScreen, id: string) {
    const r = screen.surface.widgets.get(id)!.drawnBounds({ x: 0, y: 0, w: 0, h: 0 });
    const x = r.x + r.w / 2, y = r.y + r.h / 2;
    const hit = layer.hitAt(x, y, 0, screen.id)?.screen;
    assert.ok(hit);
    assert.equal(hit.id, id);
    return { x, y, hit: { ...hit }, dx: 0, dy: 0 };
  }

  function tap(screen: KitScreen, id: string) {
    const p = point(screen, id);
    screen.point({ ...p, type: "down", tap: false });
    screen.point({ ...p, type: "up", tap: true });
  }
  return { kit, layer, shell, step, open, shelf, point, tap };
}

/** The controls share a surface and a single atlas in play. */
export function playRig(frame = TV_FRAME) {
  const { kit, layer, step } = kitRig(frame);
  const panel = new Surface(kit, "play");
  const tray = new Tray(panel);
  const trace = new Trace(panel);
  const fader = new Fader(panel);
  const recorder = new Recorder();
  const bench = benchMode(frame);
  tray.layout(frame, bench);
  trace.layout(tray.traceRect);
  fader.layout(frame, tray.bounds.y, bench);
  function draw({ depth = 2, target, selected = 0, pressed = -1, night = false, count = 1 }: {
    depth?: number; target?: number; selected?: number; pressed?: number; night?: boolean; count?: number;
  } = {}) {
    step((dt) => {
      tray.update(dt, night, selected, pressed);
      fader.update(dt, depth, 60, night, target);
      trace.sync(recorder, night);
    }, count);
  }
  draw();
  return { kit, layer, panel, tray, trace, fader, recorder, bench, draw };
}
