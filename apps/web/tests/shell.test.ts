import assert from "node:assert/strict";
import { test } from "node:test";
import { Depth, STOPS } from "../src/instrument.ts";
import { TOOL } from "../src/why/signals.ts";
import { DT, fly } from "./recording.ts";
import { playRig, screenRig } from "./shell-rig.ts";

test("quick depth changes count from the intended stop and reverse from the current view", () => {
  const depth = new Depth();
  const move = (direction: -1 | 1) => depth.set(depth.step(direction), false, false, false);
  assert.equal(STOPS[depth.value], "Fly");
  move(1);
  depth.update(0.08);
  const leaving = depth.value;
  assert.ok(leaving > 2 && leaving < 2.5);
  move(1);
  assert.equal(STOPS[depth.target], "Focus");
  move(1);
  assert.equal(STOPS[depth.target], "Eyes");
  assert.equal(depth.value, leaving);
  assert.equal(depth.step(1), 6, "the host can bump the end stop");
  depth.update(0.06);
  const turning = depth.value;
  assert.ok(turning > leaving && turning < 3);
  move(-1);
  assert.equal(STOPS[depth.target], "Focus");
  move(-1);
  move(-1);
  assert.equal(STOPS[depth.target], "Fly");
  assert.equal(depth.value, turning);
  depth.update(DT);
  assert.ok(depth.value < turning && depth.value > 2);
  move(-1);
  assert.equal(STOPS[depth.target], "Place");
  assert.equal(STOPS[depth.step(-1)], "Shelf");
  depth.update(1);
  assert.equal(depth.value, 1);
});

test("taking the moving Fader stops the lens under the finger and the next arrow catches the next tick", () => {
  const { fader, draw } = playRig();
  const depth = new Depth();
  fader.onDepth = (value, immediate) => depth.set(value, immediate, false, false);
  depth.set(4, false, false, false);
  depth.update(0.12);
  draw({ depth: depth.value });
  assert.ok(fader.press(fader.leftEdge + 18, fader.stopY(depth.value)));
  const between = fader.stopY(2.375);
  fader.drag(between);
  const underFinger = depth.value;
  assert.ok(Math.abs(underFinger - 2.375) < 1e-9);
  fader.release(between);
  depth.update(1);
  assert.equal(depth.value, underFinger);
  assert.equal(depth.target, depth.value);
  assert.equal(depth.step(-1), 2);
  assert.equal(depth.step(1), 3);
  depth.set(depth.step(1), false, false, false);
  depth.update(0.5);
  assert.equal(depth.value, 3);
});

test("malformed depth requests cannot interrupt an active move or leave the lens outside its range", () => {
  const depth = new Depth();
  depth.set(3, false, false, false);
  depth.update(0.12);
  const before = depth.value;
  for (const value of [NaN, Infinity, -Infinity]) depth.set(value, true, false, false);
  depth.update(-0.5);
  assert.equal(depth.value, before);
  assert.equal(depth.target, 3);
  depth.update(1);
  assert.equal(depth.value, 3);
  depth.set(-1, true, false, false);
  assert.equal(depth.value, 1);
  depth.set(6, true, false, false);
  assert.equal(depth.value, 5);
});

test("Reduce Motion changes the view at the dark midpoint and an interrupted fade never leaves it dim", () => {
  const depth = new Depth();
  for (const target of [3, 4, 5, 4, 3]) {
    const from = depth.value;
    depth.set(target, false, true, false);
    depth.update(0.05);
    assert.equal(depth.value, from);
    assert.equal(depth.opacity, 0.5);
    depth.update(0.05);
    assert.equal(depth.value, target);
    assert.equal(depth.opacity, 0);
    depth.update(0.1);
    assert.equal(depth.opacity, 1);
  }
  depth.set(1, false, true, false);
  depth.update(0.05);
  depth.set(2.5, true, true, false);
  assert.equal(depth.opacity, 1);
  depth.update(1);
  assert.equal(depth.value, 2.5);
});

test("Eyes takes a short clear transition on the bench or in flight", () => {
  for (const fallback of [false, true]) {
    const depth = new Depth();
    depth.set(4, true, false, fallback);
    depth.set(5, false, false, fallback);
    depth.update(0.1);
    assert.ok(depth.value > 4 && depth.value < 5);
    assert.equal(depth.opacity, 1);
    depth.update(0.1);
    if (fallback) assert.equal(depth.value, 5);
    else assert.ok(depth.value < 5);
    depth.update(0.7);
    assert.equal(depth.value, 5);
  }
});

test("going straight to Eyes and back never adds a detour to full magnification", () => {
  for (const start of [1, 2, 3, 3.5, 4]) {
    const depth = new Depth();
    depth.set(start, true, false, false);
    const lens = Math.max(0, start - 3);
    depth.set(5, false, false, false);
    depth.update(0.8);
    assert.ok(depth.value > 4 && depth.value < 5);
    assert.equal(depth.lens, lens);
    depth.update(0.1);
    depth.set(start, false, false, false);
    depth.update(0.1);
    assert.ok(depth.value > 4 && depth.value < 5);
    assert.equal(depth.lens, lens);
    depth.update(0.8);
    assert.equal(depth.value, start);
    assert.equal(depth.lens, lens);
  }
});

test("reversing a direct move to Eyes as the thumb passes Focus cannot introduce a zoom", () => {
  for (const [start, elapsed] of [[2, 0.45], [3, 0.4]]) {
    const depth = new Depth();
    depth.set(start, true, false, false);
    depth.set(5, false, false, false);
    depth.update(elapsed);
    assert.ok(depth.value > 3 && depth.value < 4);
    assert.equal(depth.lens, 0);
    depth.set(start, false, false, false);
    assert.equal(depth.lens, 0);
    for (let i = 0; i < 60; i++) {
      depth.update(1 / 60);
      assert.equal(depth.lens, 0);
    }
    assert.equal(depth.value, start);
  }
});

test("Back during the turn to Eyes eases out of the close-up already on screen", () => {
  const depth = new Depth();
  depth.set(4, true, false, false);
  depth.set(5, false, false, false);
  depth.update(0.14);
  assert.ok(depth.value > 4 && depth.value < 4.35);
  depth.set(2, false, false, false);
  assert.equal(depth.lens, 1);
  depth.update(0.01);
  assert.ok(depth.lens > 0.99 && depth.lens < 1);
  depth.update(0.9);
  assert.equal(depth.value, 2);
  assert.equal(depth.lens, 0);
});

test("a tool can leave a trace as depth and daylight change without moving focus or repainting the instrument", () => {
  const { panel, layer, trace, tray, fader, draw, recorder } = playRig();
  const body = fly();
  const { draws } = layer.atlas;
  for (const page of layer.atlas.pages) page.uploaded();
  const tools = [TOOL.sugar, TOOL.bitter, TOOL.feather, TOOL.air, TOOL.ball];
  for (let i = 0; i < 120; i++) {
    const selected = Math.floor(i / 24);
    const held = i % 24 < 12;
    recorder.record(DT, body, held ? tools[selected] : 0);
    draw({ selected, pressed: held ? selected : -1, depth: 1 + i / 30, night: i >= 60 });
    const { x, y, w, h } = tray.keyRect(selected);
    assert.equal(tray.hit(x + w / 2, y + h / 2), selected);
    assert.ok(!fader.hit(x + w / 2, y + h / 2));
    assert.equal(panel.focus.current, null);
    assert.ok(panel.ring.culled);
  }
  assert.ok(trace.visibleIn >= tools.length);
  assert.equal(layer.atlas.draws, draws);
  assert.ok(layer.atlas.pages.every((page) => !page.full && page.dirtyCount === 0));
});

test("leaving Shelf mid-press cancels the pending choice even when the same postcard is under the release", () => {
  const { shelf, step, point, tap } = screenRig();
  const choices: string[] = [];
  const screen = shelf("full", { choose: (place) => choices.push(place) });
  const p = point(screen, "place:lab");
  screen.point({ ...p, type: "down", tap: false });
  screen.hide();
  step(screen);
  screen.show();
  screen.enter();
  screen.point({ ...p, type: "up", tap: true });
  assert.deepEqual(choices, []);
  step(screen, 60);
  tap(screen, "place:lab");
  assert.deepEqual(choices, ["lab"]);
});
