import assert from "node:assert/strict";
import { mock, test } from "node:test";
import { World, WORLDS } from "@fly/world";
import { FEELS, HOLD_EVERY, Haptics } from "../src/haptics.ts";
import type { Device } from "../src/input.ts";
import type { Life } from "../src/life.ts";
import { Hands } from "../src/tools/hands.ts";

type Effect = { duration: number; weakMagnitude: number; strongMagnitude: number };

function setup(device: Device) {
  const devices = { current: device };
  const played: Effect[] = [];
  const buzzed: (number | number[])[] = [];
  const pad = { connected: true, vibrationActuator: { playEffect: (_type: "dual-rumble", e: Effect) => (played.push({ ...e }), Promise.resolve("complete")) } };
  const haptics = new Haptics(devices, () => [null, { connected: true, vibrationActuator: null }, pad], (p) => (buzzed.push(Array.isArray(p) ? [...p] : p), true));
  return { devices, played, buzzed, haptics };
}

test("nothing rumbles where nothing can: the remote, a mouse, a keyboard", () => {
  for (const device of ["remote", "mouse", "keys"] as const) {
    const { played, buzzed, haptics } = setup(device);
    for (const kind of Object.keys(FEELS) as (keyof typeof FEELS)[]) haptics.feel(kind);
    haptics.held(1, 0, 1);
    assert.equal(played.length + buzzed.length, 0, device);
  }
});

test("a pad feels each one-off at its designed strength", () => {
  const { played, haptics } = setup("pad");
  for (const kind of ["drop", "land", "swoop", "takeoff"] as const) {
    haptics.feel(kind);
    const feel = FEELS[kind];
    assert.deepEqual(played.at(-1), { startDelay: 0, duration: feel.ms, weakMagnitude: feel.weak, strongMagnitude: feel.strong });
  }
  assert.equal(played.length, 4);
});

test("rumble off sends nothing to pads or phones, for one-offs and held tools; on resumes them", () => {
  for (const device of ["pad", "touch"] as const) {
    const { played, buzzed, haptics } = setup(device);
    haptics.enabled = false;
    for (const kind of Object.keys(FEELS) as (keyof typeof FEELS)[]) haptics.feel(kind);
    for (let frame = 0; frame < 60; frame++) {
      haptics.held(1, 0, 1 / 60);
      haptics.held(0, 1, 1 / 60);
    }
    assert.equal(played.length + buzzed.length, 0, device);
    haptics.enabled = true;
    haptics.feel("drop");
    haptics.held(1, 0, 1 / 60);
    assert.equal(played.length + buzzed.length, 2, device);
  }
});

test("turning rumble off silences a queued second knock", () => {
  mock.timers.enable({ apis: ["setTimeout"] });
  try {
    const { played, haptics } = setup("pad");
    haptics.feel("blocked");
    assert.equal(played.length, 1);
    haptics.enabled = false;
    mock.timers.tick(FEELS.blocked.again!);
    assert.equal(played.length, 1);
  } finally {
    mock.timers.reset();
  }
});

test("a refusal is two knocks, the second after the first has played (a new effect would cut it short)", () => {
  mock.timers.enable({ apis: ["setTimeout"] });
  try {
    const { played, haptics } = setup("pad");
    haptics.feel("blocked");
    assert.equal(played.length, 1);
    mock.timers.tick(FEELS.blocked.again! - 1);
    assert.equal(played.length, 1);
    mock.timers.tick(1);
    assert.equal(played.length, 2);
    assert.deepEqual(played[1], played[0]);
  } finally {
    mock.timers.reset();
  }
});

test("a phone buzzes instead, shorter for a lighter feel, and twice for a refusal", () => {
  const { buzzed, haptics } = setup("touch");
  haptics.feel("land");
  haptics.feel("takeoff");
  haptics.feel("blocked");
  assert.equal(buzzed.length, 3);
  assert.ok((buzzed[0] as number) < (buzzed[1] as number));
  const [on, off, again] = buzzed[2] as number[];
  assert.equal(on, again);
  assert.equal(on + off, FEELS.blocked.again);
});

test("a held tool pulses a few times a second, not every frame, and stops when it stops", () => {
  const { played, haptics } = setup("pad");
  for (let frame = 0; frame < 60; frame++) haptics.held(1, 0, 1 / 60);
  // A second's frames: one pulse to start and one each time HOLD_EVERY has passed, to the frame.
  const pulses = played.length;
  assert.ok(pulses >= Math.floor(1000 / HOLD_EVERY) && pulses <= Math.ceil(1000 / HOLD_EVERY), String(pulses));
  assert.ok(played.every((e) => e.strongMagnitude === 0 && e.weakMagnitude > 0), "the feather is felt high and light");
  for (let frame = 0; frame < 60; frame++) haptics.held(0, 0, 1 / 60);
  assert.equal(played.length, pulses);
  haptics.held(0, 1, 1 / 60);
  assert.equal(played.length, pulses + 1, "a new hold is felt at once");
  const air = played.at(-1)!;
  assert.ok(air.strongMagnitude > air.weakMagnitude && air.duration > HOLD_EVERY, "the air is low, and runs on between pulses");
});

function phone() {
  const sent: [string, number][] = [];
  const haptics = new Haptics({ current: "touch" }, () => [], null, (event, value) => sent.push([event, value]));
  const hands = new Hands(new World(WORLDS.picnic));
  const life = {
    senses: { touched: 0 },
    body: { events: { jumped: false } },
    brain: { status: "running", regionRates: new Float32Array(4) },
  };
  const frame = (dt = 1 / 60, region = -1, playing = true) => haptics.contact(dt, playing, hands, life as unknown as Life, region);
  return { hands, life, frame, sent, haptics };
}

test("direct cues follow play, actual landing and the jump edge, never the canvas's take-off count", () => {
  const { hands, life, frame, sent, haptics } = phone();
  frame();
  haptics.cue("tool");
  haptics.cue("stop");
  haptics.cue("end");
  hands.events.dropped = "laced";
  frame();
  hands.clearEvents();
  hands.events.landed = "laced";
  life.body.events.jumped = true;
  frame();
  frame(1 / 60, -1, false);
  haptics.cue("stop");
  hands.clearEvents();
  life.body.events.jumped = false;
  frame();
  assert.deepEqual(sent.map(([event]) => event), ["tool", "stop", "end", "land", "takeoff"]);
});

test("the local feather bounds actual touch and ticks stop on leaving the fly", () => {
  const { hands, life, frame, sent } = phone();
  life.senses.touched = 1;
  frame();
  assert.equal(sent.length, 0, "touch from the world is silent");
  hands.stroke = 0.4;
  for (let i = 0; i < 60; i++) frame();
  assert.ok(sent.length >= 6 && sent.length <= 8);
  assert.ok(sent.every(([event, value]) => event === "feather" && value === 0.4));
  hands.stroke = 0;
  frame();
  hands.stroke = 1;
  life.senses.touched = 0.82;
  frame();
  assert.deepEqual(sent.at(-1), ["feather", 0.82]);
});

test("the air hum follows the physical ramp, with bounded updates, immediate release and no pulse in watching", () => {
  const { hands, frame, sent } = phone();
  for (let i = 0; i <= 72; i++) {
    hands.puffSpeed = 450 + 850 * i / 72;
    frame();
  }
  assert.deepEqual(sent[0], ["air", 450]);
  assert.ok(sent.length <= 19 && sent.length >= 14);
  assert.ok(sent.every(([event, speed], i) => event === "air" && (i === 0 || speed > sent[i - 1][1])));
  for (let i = 0; i < 10; i++) frame();
  assert.deepEqual(sent.at(-1), ["air", 1300]);
  const n = sent.length;
  for (let i = 0; i < 60; i++) frame(1 / 60, -1, false);
  assert.deepEqual(sent.slice(n), [["quiet", 0]]);
  frame();
  hands.puffSpeed = 0;
  frame();
  assert.deepEqual(sent.slice(n + 1), [["air", 1300], ["quiet", 0]]);
});

test("Inside integrates the touched region's unscaled mean rate through 20 Hz, even with tools put away", () => {
  for (const fps of [30, 60, 120]) for (const hz of [0, 0.5, 3.5, 17, 20]) {
    const { hands, life, frame, sent } = phone();
    hands.inactive = true;
    life.brain.regionRates.set([83, 13, hz, 38]);
    for (let i = 0; i < fps * 2; i++) frame(1 / fps, 2);
    assert.equal(sent.length, 2 * hz, `${hz} Hz at ${fps} fps`);
    assert.ok(sent.every(([event]) => event === "tick"));
  }
});

test("a region above 20 Hz hums and a change, lift or failed brain cancels the previous rate", () => {
  const { life, frame, sent } = phone();
  life.brain.regionRates.set([20.1, 57, 5, NaN]);
  frame(0.01, 0);
  frame(0.01, 1);
  frame(0.1, 2);
  frame(0.1, -1);
  frame(0.1, 2);
  frame(0.01, 3);
  frame(0.05, 9);
  assert.equal(sent.length, 3, "partial ticks never cross a release");
  assert.deepEqual(sent, [["hum", life.brain.regionRates[0]], ["hum", 57], ["quiet", 0]]);
  frame(0.01, 1);
  life.brain.status = "failed";
  frame(0.01, 1);
  frame(0.3, 2);
  assert.deepEqual(sent.slice(3), [["hum", 57], ["quiet", 0]]);
});

test("a missing or interrupted app bridge leaves feedback optional", () => {
  const { hands, life } = phone();
  hands.events.landed = "sugar";
  for (const send of [undefined, () => { throw Error("detached"); }]) {
    const haptics = new Haptics({ current: "touch" }, () => [], null, send);
    haptics.contact(1 / 60, true, hands, life as unknown as Life);
    haptics.cue("tool");
  }
});
