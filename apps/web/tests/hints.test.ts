import assert from "node:assert/strict";
import { test } from "node:test";
import { Sprite } from "@fly/ui";
import { TV_FRAME } from "../src/display.ts";
import { hudLayout } from "../src/ui/layout.ts";
import { PlayHud, WorldHint } from "../src/ui/shell/hud.ts";
import { kitRig } from "./shell-rig.ts";

test("the Ring hint shows the input device's button in its HUD rect and fades when dismissed", () => {
  const { kit, layer, step } = kitRig();
  const hud = new PlayHud(kit);
  const layout = hudLayout(TV_FRAME);
  hud.layout(layout, 854, 480, TV_FRAME.safe);
  const hint = layer.quads.find((q) => q instanceof Sprite && q.image === kit.icon("remote-up"));
  assert.ok(hint instanceof Sprite);
  const advance = () => step((dt) => hud.update(dt, { colour: "#ffbb00", activity: "walking", needs: [], companions: [], name: "" }));
  advance();
  assert.ok(hint.wOpacity < 0.05);
  for (const icon of ["remote-up", "pad-y", "key-tab"] as const) {
    hud.hint(icon);
    advance();
    assert.equal(hint.image, kit.icon(icon));
    assert.ok(hint.wOpacity > 0.85);
    assert.deepEqual({ x: hint.wx, y: hint.wy, w: hint.w, h: hint.h }, { ...layout.hint, x: Math.round(layout.hint.x), y: Math.round(layout.hint.y) });
    assert.equal(layer.hitAt(hint.wx + hint.w / 2, hint.wy + hint.h / 2, 0, "play"), null);
  }
  hud.hint(null);
  advance();
  assert.ok(hint.wOpacity < 0.05);
});

test("clearing a world hint for Watch hides it before the next frame", () => {
  const { kit, step } = kitRig();
  const hint = new WorldHint(kit);
  hint.show("key-enter", 100, 100);
  step((dt) => hint.update(dt));
  assert.ok(hint.root.visible && hint.root.opacity > 0.85);
  hint.hide();
  assert.equal(hint.shown, null);
  assert.equal(hint.root.visible, false);
  step((dt) => hint.update(dt));
  assert.equal(hint.root.opacity, 0);
});
