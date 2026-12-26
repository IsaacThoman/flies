import assert from "node:assert/strict";
import { test } from "node:test";
import { REGIONS } from "@fly/brain";
import { TURN_RATE, createIntent } from "@fly/body";
import { SOMA_GROUPS } from "@fly/fly";
import { COMMAND_ORDER } from "@fly/contracts";
import { uiPreferences } from "@fly/ui";
import { SENSES, TOOL } from "../src/why/signals.ts";
import { ACTIONS, AT, CAPACITY, Clip, READ_COMMANDS, READ_SENSES, Recorder, SAMPLE_HZ, STRIDE, actionsOf } from "../src/why/recorder.ts";
import { AFTER, BEFORE, explain, moments, openingEvent } from "../src/why/pick.ts";
import { readings } from "../src/why/readings.ts";
import { cardLayout, fromOnset, replaySeek } from "../src/why/replay.ts";
import { TV_FRAME } from "../src/display.ts";
import { safeRect } from "../src/ui/layout.ts";
import { frames } from "./shapes.ts";
import { DT, fly, run } from "./recording.ts";

const sense = (key: string) => SENSES.findIndex(([k]) => k === key);
const group = (rate: string) => SOMA_GROUPS.findIndex((g) => g.rate === rate);
const command = (key: string) => COMMAND_ORDER.indexOf(key as (typeof COMMAND_ORDER)[number]);

test("the recorder keeps the last twelve seconds at 30 samples a second, oldest first", () => {
  const recorder = new Recorder();
  const f = fly();
  const clip = new Clip();
  run(recorder, f, 1);
  recorder.copyTo(clip);
  assert.equal(clip.length, SAMPLE_HZ);
  // Sixteen seconds, each region's rate the time it was recorded at: only the last twelve are kept, in order.
  for (let t = 0; t < 16 - 1e-9; t += DT) {
    f.regionRates[3] = t;
    recorder.record(DT, f);
  }
  recorder.copyTo(clip);
  assert.equal(clip.length, CAPACITY);
  for (let i = 1; i < clip.length; i++) assert.ok(clip.at(i, AT.regions + 3) > clip.at(i - 1, AT.regions + 3), "oldest first");
  assert.ok(clip.at(0, AT.regions + 3) > 3.9 && clip.at(0, AT.regions + 3) < 4.1, "twelve seconds back");
  assert.ok(clip.at(CAPACITY - 1, AT.regions + 3) > 15.9, "up to now");
});

test("a sample holds each command, rate and sense at its peak since the last, so a short burst isn't missed", () => {
  const recorder = new Recorder();
  const f = fly();
  // Half a sample apart, at 60 frames a second: a giant-fiber burst and a loom one frame long.
  recorder.record(DT, f);
  f.state.command.escape = 0.8;
  f.state.stats.rates.DNp01 = 160;
  f.sensed.loomRight = 0.6;
  f.state.command.turn = -0.5;
  f.state.command.lean = -0.8;
  recorder.record(DT / 2, f);
  f.state.command.escape = 0.1;
  f.state.stats.rates.DNp01 = 20;
  f.sensed.loomRight = 0;
  f.state.command.turn = 0.2;
  f.state.command.lean = 0.25;
  recorder.record(DT, f);
  const clip = new Clip();
  recorder.copyTo(clip);
  assert.equal(clip.length, 1);
  assert.equal(clip.at(0, AT.commands + command("escape")), Math.fround(0.8));
  assert.equal(clip.at(0, AT.rates + group("DNp01")), 160);
  assert.equal(clip.at(0, AT.senses + sense("loomRight")), Math.fround(0.6));
  assert.equal(clip.at(0, AT.commands + command("turn")), -0.5, "steering keeps its sign at its largest");
  assert.equal(clip.at(0, AT.commands + command("lean")), Math.fround(-0.8), "lean is recorded with both signs");
  assert.equal(clip.at(0, AT.senses + sense("grounded")), 1);
  assert.equal(clip.at(0, AT.senses + sense("hunger")), 0.5);
  // The next sample starts again from what it is now.
  recorder.record(1 / SAMPLE_HZ, f);
  recorder.copyTo(clip);
  assert.equal(clip.at(1, AT.commands + command("escape")), Math.fround(0.1));
});

test("the recorder records nothing before the brain answers, and reads the senses and commands in their order", () => {
  const quiet = new Recorder();
  run(quiet, { ...fly(), state: null }, 1);
  assert.equal(quiet.length, 0);
  assert.equal(STRIDE, REGIONS.length + SOMA_GROUPS.length + COMMAND_ORDER.length + SENSES.length + 6);
  assert.deepEqual(READ_SENSES, SENSES.map(([key]) => key), "the senses are read in the In bars' order");
  assert.deepEqual(READ_COMMANDS, [...COMMAND_ORDER], "the commands in the brain's order");
});

test("what the body is doing is read from its intent: a take-off once, steering either way past the threshold", () => {
  const intent = { ...createIntent(), live: true };
  const bit = (a: string) => 1 << ACTIONS.indexOf(a as (typeof ACTIONS)[number]);
  assert.equal(actionsOf(intent, true, true), bit("takeoff"));
  intent.walking = true;
  intent.yawRate = 0.5 * TURN_RATE;
  assert.equal(actionsOf(intent, true, false), bit("walk") | bit("turnLeft"));
  intent.yawRate = -0.2 * TURN_RATE;
  assert.equal(actionsOf(intent, true, false), bit("walk"), "a small correction is no turn");
  intent.walking = false;
  intent.airYawRate = -4;
  assert.equal(actionsOf(intent, false, false), bit("turnRight"), "in the air, its air steering");
  // A long frame: the take-off is in the first sample it spans only.
  const recorder = new Recorder();
  const f = fly();
  f.jumped = true;
  recorder.record(3 / SAMPLE_HZ + 1e-6, f);
  const clip = new Clip();
  recorder.copyTo(clip);
  assert.equal(clip.length, 3);
  assert.deepEqual([0, 1, 2].map((i) => clip.doing(i, 0)), [true, false, false]);
});

test("a loom, then the giant fiber, then a take-off: Rewind picks the take-off, its DNp01 and flight neurons, and the loom before it", () => {
  const recorder = new Recorder();
  const f = fly();
  // Walking about, then a ball looming on its right, the giant fiber firing, and away.
  f.intent.walking = true;
  run(recorder, f, 2);
  f.intent.walking = false;
  run(recorder, f, 0.5);
  f.sensed.loomRight = 0.7;
  f.sensed.loomLeft = 0.05;
  run(recorder, f, 0.3);
  f.state.command.escape = 0.9;
  f.state.stats.rates.DNp01 = 180;
  f.jumped = true;
  run(recorder, f, 0.1);
  f.onFeet = false;
  f.sensed.grounded = false;
  f.sensed.wingbeat = 1;
  f.sensed.loomRight = 0;
  run(recorder, f, 0.6);
  // Then turning in the air, which is less striking: the take-off is still what it plays.
  f.intent.airYawRate = 3;
  run(recorder, f, 0.5);
  const clip = new Clip();
  recorder.copyTo(clip);
  const why = explain(clip);
  assert.equal(why.action, "takeoff");
  assert.deepEqual(why.groups.map((g) => SOMA_GROUPS[g].rate), ["DNp01", "flight"]);
  assert.deepEqual(why.commands.map((c) => COMMAND_ORDER[c]), ["escape", "wings"]);
  assert.deepEqual(why.senses.map((s) => SENSES[s][0]), ["loomRight"], "the loom rose before it; the wingbeat and the loss of ground came after");
  assert.ok(clip.doing(why.onset, ACTIONS.indexOf("takeoff")));
  assert.equal(why.from, why.onset - BEFORE * SAMPLE_HZ);
  assert.equal(why.to, Math.min(clip.length, why.onset + AFTER * SAMPLE_HZ + 1));
});

test("sugar under its feet, then feeding: Rewind picks feeding and MN9, with sweet before it", () => {
  const recorder = new Recorder();
  const f = fly();
  run(recorder, f, 1);
  f.sensed.sweet = 0.6;
  run(recorder, f, 0.4);
  f.intent.feeding = true;
  f.state.command.feed = 0.4;
  run(recorder, f, 1);
  const clip = new Clip();
  recorder.copyTo(clip);
  const why = explain(clip);
  assert.equal(why.action, "feed");
  assert.deepEqual(why.groups.map((g) => SOMA_GROUPS[g].rate), ["MN9"]);
  assert.deepEqual(why.senses.map((s) => SENSES[s][0]), ["sweet"]);
});

test("among actions of the same kind, the latest; a turn's side is its own DNa02; something under way since before is shown without a run-up", () => {
  const recorder = new Recorder();
  const f = fly();
  run(recorder, f, 0.5);
  f.intent.yawRate = -2;
  run(recorder, f, 0.5);
  f.intent.yawRate = 0;
  run(recorder, f, 0.5);
  f.intent.yawRate = 2;
  run(recorder, f, 0.5);
  const clip = new Clip();
  recorder.copyTo(clip);
  const turned = explain(clip);
  assert.equal(turned.action, "turnLeft", "positive yaw turns it toward its left");
  assert.deepEqual(turned.groups.map((g) => SOMA_GROUPS[g].rate), ["DNa02 left"]);
  assert.deepEqual(turned.senses, []);

  // Grooming the whole time it was recorded: no onset, the last three seconds.
  const grooming = new Recorder();
  const g = fly();
  g.intent.groom = 0.8;
  run(grooming, g, 5);
  grooming.copyTo(clip);
  const ongoing = explain(clip);
  assert.equal(ongoing.action, "groom");
  assert.equal(ongoing.onset, -1);
  assert.equal(ongoing.to - ongoing.from, (BEFORE + AFTER) * SAMPLE_HZ);
  assert.deepEqual(ongoing.groups.map((i) => SOMA_GROUPS[i].rate), ["DNg12"]);

  // Resting throughout: nothing to show but what was recorded.
  const resting = new Recorder();
  run(resting, fly(), 2);
  resting.copyTo(clip);
  const nothing = explain(clip);
  assert.equal(nothing.action, null);
  assert.deepEqual([nothing.groups, nothing.senses], [[], []]);
  assert.equal(nothing.to, clip.length);
});

test("Rewind opens on the last striking action and arrows can reach turns and unanswered inputs", () => {
  const r = new Recorder(), f = fly(), clip = new Clip();
  run(r, f, 1.5);
  f.jumped = true;
  run(r, f, 1);
  run(r, f, 0.4, TOOL.sugar);
  f.intent.feeding = true;
  run(r, f, 0.5);
  f.intent.feeding = false;
  run(r, f, 0.1);
  f.intent.feeding = true;
  run(r, f, 0.3);
  f.intent.feeding = false;
  run(r, f, 1);
  f.intent.yawRate = 2.5;
  run(r, f, 0.4);
  f.intent.yawRate = 0;
  run(r, f, 1);
  run(r, f, 0.2, TOOL.feather);
  r.copyTo(clip);
  const events = moments(clip);
  assert.deepEqual(events.map((e) => e.action), ["takeoff", null, "feed", "turnLeft", null]);
  assert.equal(events[1].input, TOOL.sugar, "without a measured taste the drop keeps its own stop");
  assert.equal(openingEvent(events), 2);
  const chosen = explain(clip);
  assert.equal(chosen.input, 0);
  assert.equal(chosen.action, "feed");
  assert.equal(chosen.onset - chosen.from, SAMPLE_HZ);
  assert.equal(explain(clip, events[4]).input, TOOL.feather);
  assert.equal(explain(clip, events[4]).groups.length, 0);
});

test("a pre-existing smell, a ball and feeding stay separate even with the ball in flight", () => {
  const r = new Recorder(), f = fly(), clip = new Clip();
  f.state.stats.rates.MN9 = 0;
  run(r, f, 1);
  f.sensed.odor = { left: [0.8], right: [0] };
  run(r, f, 0.6);
  run(r, f, 0.1, TOOL.ball);
  f.intent.feeding = true;
  f.state.stats.rates.MN9 = 16;
  run(r, f, 0.3, TOOL.ball);
  r.copyTo(clip);
  const events = moments(clip);
  assert.deepEqual(events, [
    { action: null, onset: 30, input: -1 - sense("smell") },
    { action: null, onset: 48, input: TOOL.ball },
    { action: "feed", onset: 51, input: 0 },
  ]);
  const selected = explain(clip);
  assert.equal(selected.action, "feed");
  assert.equal(selected.signal, AT.senses + sense("smell"));
  assert.equal(selected.input, 0);
  const meal = readings(clip, selected);
  assert.deepEqual(meal.rows.map((row) => row.label), ["Smell", "MN9", "Feed"]);
  assert.doesNotMatch(meal.summary, /Ball/);
  assert.equal(readings(clip, explain(clip, events[1])).summary, "Tool, Ball.");
});

test("a tool needs a matching rise during or after its use, before the action", () => {
  for (const testCase of ["already windy", "unrelated touch", "wind at onset", "wind after air"] as const) {
    const r = new Recorder(), f = fly(), clip = new Clip();
    run(r, f, 1);
    if (testCase === "already windy") f.sensed.wind = 0.8;
    run(r, f, 0.3);
    run(r, f, 0.1, TOOL.air);
    if (testCase === "wind after air") f.sensed.wind = 0.8;
    if (testCase === "unrelated touch") f.sensed.touchFrontRight = 0.9;
    run(r, f, 0.2, TOOL.air);
    if (testCase === "wind at onset") f.sensed.wind = 0.8;
    f.intent.groom = 1;
    run(r, f, 0.3, TOOL.air);
    r.copyTo(clip);
    const paired = testCase === "wind after air";
    assert.equal(explain(clip).input, paired ? TOOL.air : 0, testCase);
    assert.equal(moments(clip).some((e) => e.input === TOOL.air && !e.action), !paired, testCase);
  }
});

test("losing the ground has its own wing drive, never an invented take-off or continuing walk", () => {
  const r = new Recorder(), f = fly(), clip = new Clip();
  run(r, f, 2);
  f.intent.walking = true;
  f.intent.groom = 0.7;
  f.onFeet = false;
  f.intent.wings = f.intent.reflex = 0.62;
  run(r, f, 1);
  r.copyTo(clip);
  const chosen = explain(clip);
  assert.equal(chosen.action, "flight");
  assert.deepEqual(chosen.groups.map((i) => SOMA_GROUPS[i].rate), ["flight"]);
  assert.ok(!clip.doing(chosen.onset, ACTIONS.indexOf("takeoff")));
  assert.ok(!clip.doing(chosen.onset, ACTIONS.indexOf("walk")));
  assert.ok(!clip.doing(chosen.onset, ACTIONS.indexOf("groom")));
});

test("a tasted drop keeps both the tool interval and the rising sense at one event stop", () => {
  const r = new Recorder(), f = fly(), clip = new Clip();
  run(r, f, 1);
  run(r, f, 0.4, TOOL.sugar);
  f.sensed.sweet = 0.5;
  run(r, f, 0.2);
  f.intent.feeding = true;
  run(r, f, 0.4);
  r.copyTo(clip);
  assert.deepEqual(moments(clip), [{ action: "feed", onset: 48, input: TOOL.sugar }]);
  assert.deepEqual(explain(clip).senses, [sense("sweet")]);
  f.intent.feeding = false;
  run(r, f, 1.1);
  f.intent.feeding = true;
  run(r, f, 0.1);
  r.copyTo(clip);
  assert.ok(explain(clip).input < 0, "a later meal never pulls the drop in from outside its chart");
});

test("the anatomy, chart and controls stay in the safe area at both text scales", (t) => {
  const initial = uiPreferences.textScale;
  t.after(() => { uiPreferences.textScale = initial; });
  for (const scale of [1, 1.2]) {
    uiPreferences.textScale = scale;
    for (const [name, frame] of [["the TV", TV_FRAME] as const, ...frames()]) {
      const a = safeRect(frame);
      const { bounds: b, field, picture, track, seek, close, prev, play, next, stacked } = cardLayout(frame);
      assert.ok(b.x >= a.x && b.x + b.w <= a.x + a.w, name);
      assert.ok(b.y >= a.y && b.y + b.h <= a.y + a.h, name);
      assert.ok(stacked ? b.y - a.y >= 72 : b.x - a.x >= 100, name + " keeps a window open to the living fly");
      for (const r of [field, picture, track, seek, close, prev, play, next]) {
        assert.ok(r.x >= 0 && r.y >= 0 && r.x + r.w <= b.w && r.y + r.h <= b.h, name + " keeps everything inside");
      }
      for (const r of [seek, close, prev, play, next]) {
        assert.ok(Math.min(r.w, r.h) * frame.unit >= 44, name + " has finger-sized targets");
      }
      assert.ok(prev.x + prev.w <= play.x && play.x + play.w <= next.x, "disjoint playback buttons");
      assert.ok(seek.y + seek.h < play.y, "scrubbing never activates a playback button");
      // Seven characters in IBM Plex Mono, plus clearance for the thumb.
      const stamp = 7 * 0.6 * 14 * scale;
      if (!stacked) {
        assert.ok(track.x - field.x >= stamp + 9, name + " fits the left timestamp");
        assert.ok(field.x + field.w - track.x - track.w >= stamp + 9, name + " fits the right timestamp");
      }
      assert.ok(stacked ? picture.y + picture.h < field.y : picture.x + picture.w < field.x);
      if (name === "a phone upright" || name === "a small phone upright") assert.ok(stacked);
    }
  }
});

test("tapping a short recording seeks only among recorded samples, with no invented future", () => {
  const layout = cardLayout(TV_FRAME);
  const { track, bounds } = layout;
  const x = (fraction: number) => bounds.x + track.x + fraction * track.w;
  const why = { from: 10, to: 49 };
  const seek = (fraction: number) => replaySeek(layout, why, x(fraction), bounds.y + track.y)!;
  assert.equal(seek(-0.01), why.from);
  assert.ok(Math.abs(seek(0.5) - 29) < 1e-9);
  assert.equal(seek(1.01), why.to - 1);
  assert.equal(replaySeek(layout, why, x(0.5), bounds.y + layout.play.y + 1), null);
  assert.equal(fromOnset(-0.4), "−0.40 s");
  assert.equal(fromOnset(0), "0.00 s");
  assert.equal(fromOnset(0.25), "+0.25 s");
});
