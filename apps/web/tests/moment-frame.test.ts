import assert from "node:assert/strict";
import { test } from "node:test";
import { framingQuality } from "../src/journal/framing.ts";
import type { FramingScore } from "../src/journal/framing.ts";
import { MAX_MOMENT_HOLDS, momentFrame, rankMomentFrame } from "../src/journal/moment-frame.ts";

test("a sighting ranks from its due time and develops a held frame when the window ends", () => {
  assert.equal(momentFrame(2.99, 3, 10, 0), "wait");
  assert.equal(momentFrame(3, 3, 10, 0), "rank");
  assert.equal(momentFrame(5.49, 3, 10, MAX_MOMENT_HOLDS - 1), "rank");
  assert.equal(momentFrame(5.49, 3, 10, MAX_MOMENT_HOLDS), "wait");
  assert.equal(momentFrame(5.5, 3, 10, 1), "develop");
  assert.equal(momentFrame(11, 3, 10, 1), "develop", "a held frame survives a gap in rendering");
});

test("a sighting with no ranked frame can fall back through its deadline", () => {
  assert.equal(momentFrame(5.5, 3, 10, 0), "fallback");
  assert.equal(momentFrame(10, 3, 10, 0), "fallback");
  assert.equal(momentFrame(10.01, 3, 10, 0), "expire");
});

test("ranked frames need room, visibility and a clear improvement to replace a held frame", () => {
  const first: FramingScore = { stars: 2, inFrame: true, fill: 0.13, size: 0.45, facing: 0.5, visibility: 2 / 3, sharpness: 1 };
  const best = framingQuality(first);
  assert.equal(rankMomentFrame(first, -Infinity), "hold");
  assert.equal(rankMomentFrame(first, best), null);
  assert.equal(rankMomentFrame({ ...first, facing: 0.6 }, best), null);
  assert.equal(rankMomentFrame({ ...first, visibility: 1 }, best), "hold");
  assert.equal(rankMomentFrame({ ...first, inFrame: false }, -Infinity), null);
  assert.equal(rankMomentFrame({ ...first, size: 0 }, -Infinity), null);
  assert.equal(rankMomentFrame({ ...first, visibility: 1 / 3 }, -Infinity), null);
});

test("a top-rated frame is ready to develop immediately", () => {
  const excellent: FramingScore = { stars: 3, inFrame: true, fill: 0.25, size: 1, facing: 0.5, visibility: 1, sharpness: 1 };
  assert.equal(rankMomentFrame(excellent, framingQuality(excellent) - 0.01), "develop");
});
