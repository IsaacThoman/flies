import assert from "node:assert/strict";
import { test } from "node:test";
import { createFly } from "@fly/fly";
import type { Box } from "@fly/ui";
import { createLab } from "@fly/world";
import { browserLayout } from "../src/accessibility/layout.ts";
import { MenuAccess } from "../src/accessibility/model.ts";
import { frameFor } from "../src/display.ts";
import type { Frame } from "../src/display.ts";
import type { Game } from "../src/game.ts";
import { Depth } from "../src/instrument.ts";
import { benchLayout } from "../src/nerves/panel.ts";
import { Hands, selectTrayTool } from "../src/tools/hands.ts";
import { safeRect } from "../src/ui/layout.ts";
import { SyncScreen } from "../src/ui/screens/sync.ts";
import { AboutScreen } from "../src/ui/shell/about.ts";
import { ReplayView } from "../src/why/replay.ts";
import { fly, run } from "./recording.ts";
import { frames } from "./shapes.ts";
import { playRig, screenRig } from "./shell-rig.ts";

function matches(actual: Box | undefined, expected: Box) {
  assert.ok(actual);
  for (const k of ["x", "y", "w", "h"] as const) assert.ok(Math.abs(actual[k] - expected[k]) < 1e-6, k);
}

function check(frame: Frame, layout: ReturnType<typeof browserLayout>) {
  const safe = safeRect(frame);
  const boxes = new Map(layout.items);
  boxes.set("heading", layout.heading);
  if (layout.body) boxes.set("body", layout.body);
  for (const [id, a] of boxes) {
    assert.ok(a.w > 0 && a.h > 0 && a.x >= safe.x && a.y >= safe.y &&
      a.x + a.w <= safe.x + safe.w + 1e-6 && a.y + a.h <= safe.y + safe.h + 1e-6, id);
    for (const [other, b] of boxes) if (other !== id) {
      assert.ok(a.x + a.w <= b.x + 1e-6 || b.x + b.w <= a.x + 1e-6 ||
        a.y + a.h <= b.y + 1e-6 || b.y + b.h <= a.y + 1e-6, id + " overlaps " + other);
    }
  }
}

test("the mirror follows the Tray, Trace and Fader and gives each named action separate space", () => {
  const hands = new Hands(createLab());
  selectTrayTool(hands, 2);
  for (const [, frame] of frames()) {
    const { panel, tray, trace, fader, recorder, draw, bench } = playRig(frame);
    const model = new MenuAccess({
      screen: "play", here: "lab", hands, panel, tray, trace, fader, depth: new Depth(),
      accessScale: fader.scaleReading(2, 60), xray: { amount: 0 }, eyesView: { state: bench ? "bench" : "hidden" },
    } as unknown as Game);
    const layout = () => browserLayout(frame, model.read(), tray);
    matches(layout().items.get("trace"), tray.traceRect);
    run(recorder, fly(), 0.1);
    draw();
    const result = layout();
    check(frame, result);
    const { items } = result;
    matches(items.get("tool:sugar"), tray.keyRect(0));
    matches(items.get("tool:ball"), tray.keyRect(4));
    matches(items.get("open-rewind"), tray.traceRect);
    matches(items.get("fader"), fader.root);
    if (bench) matches(items.get("nerves-lens"), benchLayout(frame));
    for (const id of ["face", "back-stroke", "shelf"]) assert.ok(items.has(id));
  }
});

test("Rewind uses the recording's own screen bounds after each relayout", () => {
  const { layer, recorder } = playRig();
  run(recorder, fly(), 1);
  const why = new ReplayView(createFly().nerves, layer);
  why.open(recorder);
  const model = new MenuAccess({ screen: "play", replaying: true, why } as unknown as Game);
  for (const [, frame] of frames()) {
    why.layout(frame);
    const state = model.read();
    const result = browserLayout(frame, state);
    check(frame, result);
    assert.ok(result.items.has("why-timeline"));
    for (const item of state.items) matches(result.items.get(item.id), item.bounds!);
  }
});

test("clipped Shelf postcards and readings stay reachable and follow focus without covering the footer", () => {
  const frame = frameFor(320, 568, undefined, true);
  const rows = ["banana", "fruit", "fly food"].map(smell => ({ smell, sweet: 0.2, fright: 0.1, edges: { sweet: 1, fright: 1 }, kcs: 1 }));
  const rig = screenRig(frame, { smellMemory: () => rows, syncLabel: "Transfer fly", weatherOutside: true });
  const shelf = rig.shelf();
  const model = new MenuAccess({ screen: "shelf", screens: { shelf } } as unknown as Game);
  const layout = () => browserLayout(frame, model.read());
  const first = layout();
  check(frame, first);
  assert.ok(first.items.get("place:picnic")!.w < first.items.get("place:lab")!.w);
  assert.equal(first.items.get("place:picnic")!.w * frame.unit, 44);
  for (const id of ["place:restaurant", "about", "place:lab"]) {
    shelf.access({ id, action: "focus" });
    rig.step(shelf, 60);
    const result = layout();
    check(frame, result);
    matches(result.items.get(id), shelf.surface.widgets.get(id)!.bounds({ x: 0, y: 0, w: 0, h: 0 }));
    if (id === "place:restaurant") assert.equal(result.items.get("place:windowsill")!.w * frame.unit, 44);
    if (id === "about") matches(result.items.get("smells"), shelf.accessItems().find(item => item.id === "smells")!.bounds!);
  }
});

test("About and the notice reader keep their title and copy clear of the active keys", () => {
  const frame = frameFor(402, 874, { top: 62, bottom: 34, left: 0, right: 0 }, true);
  const { kit, shell, open } = screenRig(frame);
  const about = new AboutScreen(shell, kit);
  open(about);
  const model = new MenuAccess({ screen: "about", screens: { about } } as unknown as Game);
  for (const id of ["acknowledgements", "back"]) {
    const layout = browserLayout(frame, model.read());
    check(frame, layout);
    const back = layout.items.get("back")!;
    assert.ok(layout.heading.x >= back.x + back.w && layout.body!.y >= back.y + back.h);
    about.surface.access({ id, action: "activate" });
  }
});

test("an offscreen Back key cannot pull the transfer heading over Import file", () => {
  const frame = frameFor(320, 300, { top: 24, right: 0, bottom: 20, left: 0 }, true);
  const { kit, shell, open } = screenRig(frame, {
    syncView: () => ({
      title: "Transfer code ready", icon: "share", canGoBack: true,
      detail: "Open the code or file on the other screen.",
      actions: [
        { id: "transfer-copy", label: "Copy code", icon: "share" },
        { id: "transfer-file", label: "Export file", icon: "save" },
        { id: "transfer-paste", label: "Paste code", icon: "pencil" },
        { id: "transfer-read", label: "Import file", icon: "save" },
      ],
    }),
  });
  const sync = new SyncScreen(shell, kit);
  open(sync);
  const model = new MenuAccess({ screen: "sync", screens: { sync } } as unknown as Game);
  const state = model.read();
  check(frame, browserLayout(frame, state));
  // Keep the cropped, single-column case covered even if the panel reflows.
  let y = 20;
  for (const item of state.items) {
    if (item.id === "back") item.bounds = { x: 22, y: -40, w: 40, h: 40 };
    else {
      item.bounds = { x: 22, y, w: 212, h: 40 };
      y += 52;
    }
  }
  check(frame, browserLayout(frame, state));
});
