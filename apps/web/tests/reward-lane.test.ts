import assert from "node:assert/strict";
import { test } from "node:test";
import { frameFor, TV_FRAME } from "../src/display.ts";
import { hudLayout, safeRect } from "../src/ui/layout.ts";
import { RewardLane } from "../src/ui/shell/reward-lane.ts";

test("reward lanes clear the occupied corners, badge and fly at common screen sizes", () => {
  const frames = [
    TV_FRAME,
    frameFor(390, 844, { top: 47, bottom: 34, left: 0, right: 0 }, true),
    frameFor(844, 390, { top: 0, bottom: 21, left: 47, right: 47 }, true),
    frameFor(1024, 768, undefined, true),
    frameFor(1440, 900),
  ];
  for (const frame of frames) {
    const area = safeRect(frame);
    const hud = hudLayout(frame);
    const left = area.x + 8;
    const right = area.x + area.w - 8;
    const bottom = area.y + area.h - 8;
    const flyX = hud.cx;
    const flyY = area.y + area.h * 0.52;
    const radius = 20;
    const lane = new RewardLane();
    lane.begin(left, hud.topClear, right, bottom, flyX, flyY, radius);
    // A picture in each top corner, as with the lenses and Stats enabled.
    lane.block(left, hud.topClear, 90, 65);
    lane.block(right - 90, hud.topClear, 90, 100);
    const compact = frame.coarse && frame.design.height < 400;
    const w = compact ? 154 : 176;
    const h = compact ? 140 : 160;
    assert.ok(lane.place(w, h, true, false), String(frame.aspect));
    assert.ok(lane.y >= hud.topClear + 65);
    assert.ok(lane.y + h <= bottom);
    assert.ok(lane.x + w <= flyX - radius || lane.x >= flyX + radius || lane.y >= flyY + radius || lane.y + h <= flyY - radius);
  }
});

test("a blocked lane relocates only as needed and returns no placement without clearance", () => {
  const lane = new RewardLane();
  lane.begin(0, 0, 480, 280, Infinity, 0, 0);
  assert.ok(lane.place(160, 140, true, true));
  assert.deepEqual([lane.x, lane.y], [320, 140]);
  lane.block(320, 140, 160, 140);
  assert.ok(lane.place(160, 140, true, true));
  assert.deepEqual([lane.x, lane.y], [0, 140]);
  lane.begin(0, 0, 480, 280, Infinity, 0, 0);
  assert.ok(lane.place(160, 140, true, true));
  assert.deepEqual([lane.x, lane.y], [0, 140]);
  lane.block(0, 0, 480, 280);
  assert.equal(lane.place(160, 140, true, true), false);
});
