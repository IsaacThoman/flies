import assert from "node:assert/strict";
import { test } from "node:test";
import { Arrival, BLACK, FADE, FIND_AT, NAME_AT, OFFER_AFTER, REMIND_AFTER } from "../src/arrival.ts";

const run = (a: Arrival, seconds: number, awake: boolean) => {
  let opened = 0;
  for (let t = 0; t < seconds - 1e-9; t += 1 / 60) if (a.update(1 / 60, awake)) opened++;
  return opened;
};

test("from black, the whole place, then the fly, then the name card once", () => {
  const a = new Arrival();
  assert.equal(a.veil, 1);
  assert.ok(a.wide && a.filming);
  run(a, BLACK + FADE / 2, false);
  assert.ok(a.veil > 0 && a.veil < 1, "fading up");
  run(a, FIND_AT - a.time + 0.05, false);
  assert.equal(a.veil, 0);
  assert.ok(!a.wide, "the camera has gone to find the fly");
  assert.equal(run(a, NAME_AT - a.time + 1, false), 1, "the card opens once");
  assert.equal(a.step, "name");
});

test("a press in the opening hurries it to the card, but never past the fly being found", () => {
  const a = new Arrival();
  run(a, 0.2, false);
  a.hurry();
  assert.ok(!a.wide);
  assert.equal(a.veil, 0);
  assert.equal(run(a, 1, false), 1);
});

test("named before the brain is awake, it waits, calm, and a press goes into Play to look round", () => {
  const a = new Arrival();
  run(a, NAME_AT + 0.1, false);
  a.named(false);
  assert.equal(a.step, "wake");
  assert.ok(a.filming);
  a.explore();
  assert.ok(!a.filming, "into Play");
  run(a, 30, false);
  assert.equal(a.step, "wake", "the Ring isn't offered to a fly that can't yet eat");
  run(a, 0.1, true);
  assert.equal(a.step, "offer");
});

test("the meal is the fly's: a drop, the reminder only after a long while without eating, and the end only once it ate", () => {
  const a = new Arrival();
  run(a, NAME_AT + 0.1, true);
  a.named(true);
  assert.equal(a.step, "offer");
  run(a, OFFER_AFTER, true);
  a.offered();
  assert.equal(a.step, "meal");
  assert.ok(a.remind, "nothing dropped yet: the button shows at the hand");
  a.dropped();
  assert.ok(!a.remind);
  run(a, REMIND_AFTER + 0.1, true);
  assert.ok(a.remind, "nothing eaten for a while");
  assert.equal(a.step, "meal", "never ended by the clock");
  a.ate();
  assert.equal(a.step, "fed");
  a.finish();
  assert.equal(a.step, "done");
  a.ate();
  assert.equal(a.step, "done");
});
