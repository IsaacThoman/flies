import assert from "node:assert/strict";
import { test } from "node:test";
import { HitMap, Sprite, uiPreferences } from "@fly/ui";
import { TV_FRAME, frameFor } from "../src/display.ts";
import type { Frame } from "../src/display.ts";
import { EYES, STOPS } from "../src/instrument.ts";
import { benchLayout } from "../src/nerves/panel.ts";
import { loadingLayout, safeRect } from "../src/ui/layout.ts";
import { LOADING_HITS, drawBrainFailure } from "../src/ui/loading.ts";
import type { Rect } from "../src/ui/layout.ts";
import NOTICES from "../src/ui/notices.json" with { type: "json" };
import { AboutScreen } from "../src/ui/shell/about.ts";
import { playRig, screenRig } from "./shell-rig.ts";
import { blankCanvas, writtenOn } from "./canvas.ts";
import { frames } from "./shapes.ts";

const inside = (r: Rect, a: Rect, slack = 0.5) => r.x >= a.x - slack && r.y >= a.y - slack && r.x + r.w <= a.x + a.w + slack && r.y + r.h <= a.y + a.h + slack;
const overlaps = (a: Rect, b: Rect) => a.x < b.x + b.w && b.x < a.x + a.w && a.y < b.y + b.h && b.y < a.y + a.h;

const sizes: [string, Frame][] = [
  ["TV", TV_FRAME], ...frames(),
  ["a short and narrow window", frameFor(390, 300)],
  ["a short phone on its side", frameFor(568, 320, { left: 12, right: 12, top: 4, bottom: 8 }, true)],
];

/** Equal to the hundredth of a design unit. */
function near(actual: Record<string, number>, expected: Record<string, number>) {
  for (const key of Object.keys(expected)) assert.ok(Math.abs(actual[key] - expected[key]) < 0.01, `${key}: ${actual[key]}, expected ${expected[key]}`);
}

test("a retry key and failure message fit the safe area at every shape", () => {
  const tv = loadingLayout(TV_FRAME);
  near(tv.failure, { x: 207, y: 157, w: 440, h: 166 });
  near(tv.retry, { x: 344, y: 264, w: 166, h: 44 });
  const failed = { status: "failed", error: "", neurons: 0, failure: "download", phase: "download", progress: 0.4, source: { received: 4e6, total: 14.2e6, from: "network" }, retry() {} } as unknown as Parameters<typeof drawBrainFailure>[1];
  for (const [name, frame] of frames()) {
    const l = loadingLayout(frame);
    const a = safeRect(frame);
    for (const [part, r] of Object.entries({ failure: l.failure, retry: l.retry })) assert.ok(inside(r, a), `${name}: the ${part} inside the safe area`);
    assert.ok(inside(l.retry, l.failure), `${name}: Try again inside its panel`);
    assert.ok(l.retry.h >= 44, name);
    if (frame.coarse) assert.ok(l.retry.h * frame.unit >= 42 && l.retry.w * frame.unit >= 120, `${name}: Try again ${(l.retry.w * frame.unit).toFixed(0)}×${(l.retry.h * frame.unit).toFixed(0)} px`);
    const hits = new HitMap();
    hits.begin("loading");
    drawBrainFailure(blankCanvas(), failed, l, hits);
    const hit = hits.at(l.retry.x + l.retry.w / 2, l.retry.y + l.retry.h / 2);
    assert.equal(hit?.kind, LOADING_HITS.retry, `${name}: Try again is where it is drawn`);
  }
});

test("the TV’s Tray sits on the lower title-safe line with the Fader centred on the right", () => {
  const { tray, trace, fader } = playRig();
  const bottom = 480 - 60 / 2.25;
  near(tray.bounds, { x: 263, y: bottom - 100, w: 328, h: 100 });
  near(tray.traceRect, { x: 271, y: bottom - 93, w: 312, h: 34 });
  assert.equal(trace.root.y, tray.traceRect.y);
  const { x, y, w, h } = fader.root;
  near({ x, y, w, h }, { x: 854 * (1 - 80 / 1920) - 36, y: 118, w: 36, h: 244 });
});

test("the Tray, Fader, ruler and tablet field share the safe area without covering one another", () => {
  for (const [name, frame] of sizes) {
    const { tray, trace, fader, bench, panel, layer } = playRig(frame);
    const scale = panel.widgets.get("scale")!.drawnBounds({ x: 0, y: 0, w: 0, h: 0 });
    const parts: [string, Rect][] = [["Tray", tray.bounds], ["Fader", fader.root], ["Scale", scale]];
    if (bench) parts.push(["Bench", benchLayout(frame)]);
    for (const [i, [id, rect]] of parts.entries()) {
      assert.ok(rect.w > 0 && rect.h > 0 && inside(rect, safeRect(frame)), name + " " + id);
      for (const [other, r] of parts.slice(i + 1)) assert.ok(!overlaps(rect, r), name + " " + id + " and " + other);
    }
    assert.ok(inside(trace.root, tray.bounds), name);
    assert.ok(trace.root.y + trace.root.h < tray.keyRect(0).y, name);
    // The game asks the Fader first, even where its target reaches past the rail.
    for (const x of [tray.bounds.x, tray.bounds.x + tray.bounds.w]) {
      for (const y of [tray.bounds.y, tray.bounds.y + tray.bounds.h]) assert.ok(!fader.hit(x, y), name);
    }
    assert.equal(layer.atlas.stats.failed, 0, name);
  }
});

test("the end targets and large stop names leave the ruler and Trace clear, even when the ruler moves above the rail", (t) => {
  const original = uiPreferences.textScale;
  t.after(() => { uiPreferences.textScale = original; });
  uiPreferences.textScale = 1.2;
  for (const [name, frame] of [...sizes,
    ["a narrow phone", frameFor(280, 600, undefined, true)] as const,
    ["a narrow phone on its side", frameFor(600, 280, undefined, true)] as const,
    ["a short notched phone", frameFor(758, 320, { left: 47, right: 47, top: 0, bottom: 17 }, true)] as const,
    ["a small tablet", frameFor(546, 510, { left: 0, right: 0, top: 24, bottom: 20 }, true)] as const,
  ]) {
    const { fader, tray, panel, layer, draw } = playRig(frame);
    const ruler = panel.widgets.get("scale")!.drawnBounds({ x: 0, y: 0, w: 0, h: 0 });
    const interval = (fader.stopY(0) - fader.stopY(EYES)) / EYES;
    const targets = { x: fader.leftEdge - 4, y: fader.stopY(EYES) - interval / 2, w: 44, h: STOPS.length * interval };
    assert.ok(!overlaps(targets, tray.bounds) && !overlaps(targets, ruler), name);
    if (frame.coarse) assert.ok(inside(targets, safeRect(frame)) && interval * frame.unit >= 44, name);
    for (const depth of [1, 2, 3, 4]) {
      draw({ depth, selected: 2 });
      const label = layer.quads.find(q => q instanceof Sprite && !q.culled && q.image.name.endsWith(STOPS[depth]));
      assert.ok(label instanceof Sprite, name);
      const box = { x: label.wx, y: label.wy, w: label.w, h: label.h };
      assert.ok(inside(box, safeRect(frame)) && !overlaps(box, tray.bounds) && !overlaps(box, ruler), name + " " + STOPS[depth]);
    }
  }
});

test("large tool names leave the ruler clear, and the middle of a short landscape view open for the fly", (t) => {
  const original = uiPreferences.textScale;
  t.after(() => { uiPreferences.textScale = original; });
  uiPreferences.textScale = 1.2;
  for (const [name, frame] of [...sizes, ["a narrow phone", frameFor(280, 600, undefined, true)] as const]) {
    const { tray, panel, layer, draw } = playRig(frame);
    draw({ selected: 2 });
    const label = layer.quads.find((q) => q instanceof Sprite && q.image.name === "tray:day:feather" && !q.culled);
    assert.ok(label, name);
    const scale = panel.widgets.get("scale")!.drawnBounds({ x: 0, y: 0, w: 0, h: 0 });
    assert.ok(inside(label, safeRect(frame)) && !overlaps(label, scale), name);
    assert.ok(label.y + label.h <= tray.bounds.y, name);
    if (frame.design.height < 400) assert.ok(label.x + label.w < frame.design.width / 2, name);
  }
});

test("the tablet's Inside invitation takes a tap at the far end of its text and leaves the bench alone", (t) => {
  const original = uiPreferences.textScale;
  t.after(() => { uiPreferences.textScale = original; });
  uiPreferences.textScale = 1.2;
  for (const [width, height] of [[546, 510], [1194, 834], [1376, 1032]]) {
    const frame = frameFor(width, height, { left: 0, right: 0, top: 24, bottom: 20 }, true);
    const { tray, fader, layer, draw } = playRig(frame);
    const label = layer.quads.find((q) => q instanceof Sprite && !q.culled && q.image.name.endsWith("Inside"));
    assert.ok(label instanceof Sprite);
    const g = blankCanvas();
    const { image } = label;
    image.paint(g, image.w, image.h, image.hits);
    const [word] = writtenOn(g);
    assert.equal(word.align, "right");
    const x = label.wx + word.x - word.width, y = label.wy + word.y;
    assert.equal(tray.hit(x, y), -1);
    assert.ok(!fader.hit(benchLayout(frame).split, y));
    let target = 0;
    fader.onDepth = (depth) => { target = depth; };
    assert.ok(fader.press(x, y));
    fader.release(y);
    assert.equal(target, 3);
    draw({ depth: target });
    assert.ok(!fader.hit(x, y));
  }
});

test("the focused plate row stays clear of its neighbours and follows the remote through a clipped phone layout", () => {
  for (const [name, frame] of sizes) {
    const { shelf, layer, step } = screenRig(frame, { weatherOutside: true, syncLabel: "Transfer fly" });
    const screen = shelf();
    const pane = screen.pane!;
    assert.ok(inside(pane, safeRect(frame)), name);
    const box = (id: string) => screen.surface.widgets.get(id)!.drawnBounds({ x: 0, y: 0, w: 0, h: 0 });
    const controls = ["light", "pace", "delay", "weather", "about", "sync"];
    for (const id of controls) {
      screen.press(id === "sync" ? "right" : "down", false);
      step(screen, 60);
      assert.equal(screen.focusId, id, name);
      const rect = box(id);
      assert.ok(inside(rect, pane), name + " " + id);
      assert.equal(layer.hitAt(rect.x + rect.w / 2, rect.y + rect.h / 2, 0, screen.id)?.hit.id, id, name);
      for (const other of controls) if (other !== id) {
        assert.ok(!overlaps(rect, box(other)), name + " " + id + " and " + other);
      }
    }
  }
});

test("About keeps its reading and notice controls safe and every notice reachable by remote at large type", (t) => {
  const original = uiPreferences.textScale;
  t.after(() => { uiPreferences.textScale = original; });
  uiPreferences.textScale = 1.2;
  for (const [name, frame] of sizes) {
    const { kit, layer, step, open, shell } = screenRig(frame);
    const screen = new AboutScreen(shell, kit);
    open(screen);
    const check = (id: string) => {
      const { x, y, w, h } = screen.surface.widgets.get(id)!.bounds({ x: 0, y: 0, w: 0, h: 0 });
      assert.ok(inside({ x, y, w, h }, safeRect(frame)), `${name}: ${id}`);
      assert.equal(layer.hitAt(x + w / 2, y + h / 2, 0, screen.id)?.hit.id, id, name);
    };
    assert.ok(inside(screen.pane!, safeRect(frame)), name);
    check("acknowledgements");
    check("back");

    screen.press("select", false);
    step(screen, 60);
    check("next-notice");
    check("previous-notice");
    const d: DOMStringMap = {};
    for (let i = 0; i < NOTICES.length; i++) {
      screen.publish(d);
      assert.equal(d.acknowledgement, String(i), name);
      screen.press("right", false);
    }
    screen.press("back", false);
    screen.publish(d);
    assert.equal(d.acknowledgement, "", name);
  }
});
