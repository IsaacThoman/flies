import assert from "node:assert/strict";
import { test } from "node:test";
import { SOMA_GROUPS } from "@fly/fly";
import { FocusTime } from "../src/nerves/focus-time.ts";
import { STRUCTURES, structureRate } from "../src/nerves/structures.ts";
import { fly } from "./recording.ts";

test("steadying a structure temporarily holds the selected pace, leaving Focus clears both controls", () => {
  const time = new FocusTime();
  assert.equal(time.step(true, false), 1);
  time.quarter = true;
  assert.equal(time.step(true, false), 0.25);
  assert.equal(time.step(true, true), 0);
  assert.equal(time.paused, false);
  assert.equal(time.step(true, false), 0.25);
  time.paused = true;
  assert.equal(time.step(true, true), 0);
  assert.equal(time.step(true, false), 0);
  time.quarter = false;
  assert.equal(time.step(true, false), 0);
  time.quarter = true;
  assert.equal(time.step(false, true), 1);
  assert.equal(time.step(true, false), 1);
  assert.equal(time.paused || time.quarter, false);
});

test("a late brain reply cannot change any paused rate, even when selecting another structure", () => {
  const time = new FocusTime(), f = fly();
  const rates = f.state.stats.rates;
  for (let i = 0; i < f.regionRates.length; i++) f.regionRates[i] = i + 0.25;
  SOMA_GROUPS.forEach((s, i) => { rates[s.rate] = 30 + i; });
  const seen = STRUCTURES.map((_, i) => structureRate(i, f.regionRates, rates));
  time.sample(f.regionRates, rates);
  time.paused = true;
  time.step(true, false);
  f.regionRates.fill(0);
  for (const s of SOMA_GROUPS) rates[s.rate] = 0;
  time.sample(f.regionRates, rates);
  assert.deepEqual(STRUCTURES.map((_, i) => time.hz(i)), seen);
  time.paused = false;
  time.step(true, false);
  time.sample(f.regionRates);
  for (const [i, s] of STRUCTURES.entries()) assert.equal(time.hz(i), structureRate(i, f.regionRates), s.id);
});
