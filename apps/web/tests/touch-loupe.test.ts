import assert from "node:assert/strict";
import { test } from "node:test";
import { frameFor } from "../src/display.ts";
import { positionLens, sampleLens } from "../src/ui/touch-loupe.ts";

test("the tool and anatomy lenses stay clear of the fingertip and inside phone and Split View safe areas", () => {
  const at = { x: 0, y: 0, size: 0 };
  for (const [w, h] of [[390, 844], [844, 390], [430, 932], [932, 430], [820, 1180], [1180, 820], [507, 820], [375, 820]]) {
    const safe = { top: h > w ? 59 : 0, bottom: 34, left: h > w ? 0 : 59, right: h > w ? 0 : 59 };
    const frame = frameFor(w, h, safe, true);
    for (const size of [92, 108]) for (const [x, y] of [[0.5, 0.5], [0.01, 0.9], [0.99, 0.9], [0.5, 0.05], [0.5, 0.95]]) {
      positionLens(frame, x, y, at, size);
      assert.equal(at.size, size);
      const r = at.size / 2;
      assert.ok(at.x - r >= safe.left && at.x + r <= w - safe.right);
      assert.ok(at.y - r >= safe.top && at.y + r <= h - safe.bottom);
      assert.ok(Math.hypot(at.x - x * w, at.y - y * h) >= r + 22, `${w}×${h}: the lens covers the fingertip`);
    }
  }
});


test("in landscape the lens can move sideways to keep the whole circle above the Trace", () => {
  const frame = frameFor(659, 393, undefined, true);
  const field = { top: 50, right: 484, bottom: 202.4 };
  const at = { x: 0, y: 0, size: 0 };
  for (const [x, y] of [[330, 125], [592, 145], [24, 175], [312, 231]]) {
    positionLens(frame, x / 659, y / 393, at, 108, field);
    assert.equal(at.size, 108);
    assert.ok(at.y - 54 >= field.top * frame.unit);
    assert.ok(at.y + 54 <= field.bottom * frame.unit);
    assert.ok(at.x + 54 <= field.right * frame.unit);
    assert.ok(Math.hypot(x - at.x, y - at.y) >= 84);
  }
});

test("clamping a lens sample at screen edges cannot shift the point under its crosshair", () => {
  const at = { x: 0, y: 0, u: 0, v: 0 };
  for (const { width: w, height: h } of [frameFor(393, 852), frameFor(852, 393), frameFor(834, 1194), frameFor(1194, 834)]) {
    for (const sample of [32, 160]) for (const [x, y] of [[0, 0], [1, 1], [0.01, 0.99], [0.99, 0.01], [0.5, 0.5]]) {
      sampleLens(w, h, x, y, at, sample);
      assert.ok(at.x >= 0 && at.y >= 0 && at.x + sample <= w && at.y + sample <= h);
      assert.ok(Math.abs(at.x + at.u * sample - x * w) < 1e-9);
      assert.ok(Math.abs(at.y + at.v * sample - (1 - y) * h) < 1e-9);
    }
  }
});
