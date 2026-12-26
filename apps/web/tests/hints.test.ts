import assert from "node:assert/strict";
import { test } from "node:test";
import { Sprite } from "@fly/ui";
import { TV_FRAME, frameFor } from "../src/display.ts";
import { playRig } from "./shell-rig.ts";

test("the Inside invitation stays on its stop across dusk, then fades and gives its hit area back after six seconds", () => {
  for (const frame of [TV_FRAME, frameFor(320, 568, undefined, true)]) {
    const { layer, fader, draw } = playRig(frame);
    const x = fader.leftEdge - 30, y = fader.stopY(3);
    const offer = () => layer.quads.find((q) => q instanceof Sprite && !q.culled && q.image.name.endsWith("Inside"));
    const hint = offer();
    assert.ok(hint && hint.wOpacity === 1);
    assert.ok(Math.abs(hint.wy + hint.h / 2 - y) < 1);
    assert.ok(fader.hit(x, y));
    draw({ night: true, count: 330 });
    assert.equal(offer()?.wOpacity, 1);
    draw({ night: true, count: 18 });
    const fading = offer();
    assert.ok(fading && fading.wOpacity > 0 && fading.wOpacity < 1);
    draw({ night: true, count: 12 });
    assert.equal(offer(), undefined);
    assert.ok(!fader.hit(x, y));
    assert.ok(fader.hit(fader.leftEdge + 18, y), "the stop itself remains available");
  }
});

test("moving the lens dismisses the invitation early, including after a return to Fly", () => {
  const { fader, draw } = playRig();
  const x = fader.leftEdge - 30, y = fader.stopY(3);
  assert.ok(fader.hit(x, y));
  draw({ depth: 2.1 });
  assert.ok(!fader.hit(x, y));
  draw({ depth: 2, count: 90 });
  assert.ok(!fader.hit(x, y));
});

test("hiding Play removes its invitation, tool name, Trace and targets together on the next frame", () => {
  const { layer, panel, fader, trace, draw } = playRig();
  draw({ selected: 2 });
  const visible = (label: string) => layer.quads.some((q) => q instanceof Sprite && q.image.name.endsWith(label) && !q.culled);
  const hit = () => layer.hitAt(fader.leftEdge + 18, fader.stopY(3), 0, "play");
  assert.ok(visible("Inside") && visible("tray:day:feather"));
  assert.ok(!trace.root.culled && hit());
  panel.root.visible = false;
  layer.update(1 / 60);
  assert.ok(!visible("Inside") && !visible("tray:day:feather"));
  assert.ok(trace.root.culled);
  assert.equal(hit(), null);
});
