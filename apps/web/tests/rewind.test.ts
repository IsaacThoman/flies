import assert from "node:assert/strict";
import { test } from "node:test";
import { REGIONS } from "@fly/brain";
import { createFly, NERVE_PARTS, SOMA_GROUPS } from "@fly/fly";
import { MAX_PAGES, Scrim, Sprite, UiLayer, uiPreferences } from "@fly/ui";
import type { ShaderMaterial } from "three";
import { TV_FRAME, frameFor, uiPageSize } from "../src/display.ts";
import { NerveGlow } from "../src/nerves/glow.ts";
import { cardLayout, glowSeries, ReplayView } from "../src/why/replay.ts";
import { AT, Clip, KEPT_SECONDS, Recorder, SAMPLE_HZ, STRIDE } from "../src/why/recorder.ts";
import { TOOL } from "../src/why/signals.ts";
import { blankCanvas, writtenOn } from "./canvas.ts";
import { DT, fly, run } from "./recording.ts";
import { frames } from "./shapes.ts";

function setup(fullAtlas = false) {
  const g = blankCanvas();
  let rings = 0;
  g.ellipse = () => { rings++; };
  const ui = new UiLayer((width, height) => ({ width, height, getContext: () => g }));
  ui.resize(TV_FRAME.design.width, TV_FRAME.design.height, 1280, 720);
  ui.legacy.visible = false;
  if (fullAtlas) {
    const { pageWidth, pageHeight, scale } = ui.atlas;
    for (let i = 0; i < MAX_PAGES; i++) {
      ui.icon("offscreen:" + i, Math.floor((pageWidth - 2) / scale), Math.floor((pageHeight - 2) / scale), () => {});
    }
  }
  const nerves = createFly().nerves;
  const view = new ReplayView(nerves, ui);
  const glow = (view.mesh.material as ShaderMaterial).uniforms.uGlow.value as Float32Array;
  const words = () => writtenOn(g).map((w) => w.text);
  const rates = () => {
    const digits = ui.quads.filter((q): q is Sprite => q instanceof Sprite && q.visible && q.image.name.startsWith("rewind:digit:"));
    const rows = new Map<number, string>();
    for (const d of digits.sort((a, b) => a.y - b.y || a.x - b.x)) rows.set(d.y, (rows.get(d.y) ?? "") + d.image.name.slice("rewind:digit:".length));
    return [...rows.values()];
  };
  const step = (dt = DT) => {
    view.update(dt, true);
    ui.update(dt);
  };
  return { ui, nerves, glow, view, step, words, rates, rings: () => rings };
}

function takeoff() {
  const r = new Recorder(), f = fly();
  const rates = f.state.stats.rates;
  rates.DNp01 = rates.flight = 0;
  run(r, f, 1.5);
  const eye = REGIONS.findIndex((r) => r.id === "lamina-left");
  f.sensed.legsLeft = 1; // A step must not hide the smaller visual rise.
  f.regionRates[eye] = REGIONS[eye].fullHz * 0.7;
  run(r, f, 0.4, TOOL.ball);
  f.jumped = true;
  f.onFeet = false;
  f.intent.wings = f.intent.reflex = 0.62;
  f.intent.wingDrive = 0.1;
  rates.DNp01 = 187.6;
  rates.flight = 3.2;
  run(r, f, 0.2, TOOL.ball);
  rates.DNp01 = 0;
  rates.flight = 42.8;
  f.intent.wings = f.intent.wingDrive = 0.7;
  run(r, f, 2);
  return r;
}

test("every part of recorded anatomy follows the live glow envelope sample for sample", () => {
  const clip = new Clip();
  clip.length = 90;
  const parts = Math.ceil(NERVE_PARTS.length / 4) * 4;
  const out = new Float32Array(parts * clip.length).fill(-1);
  const expected = new Float32Array(out.length);
  const scratch = new Float32Array(parts), glow = new NerveGlow(scratch);
  const regions = new Float32Array(REGIONS.length);
  const readouts: Record<string, number> = {};
  for (let i = 0; i < clip.length; i++) {
    const base = i * STRIDE;
    for (let r = 0; r < regions.length; r++) {
      regions[r] = ((i + r) % 17) * 0.078 * REGIONS[r].fullHz;
      clip.data[base + AT.regions + r] = regions[r];
    }
    for (let s = 0; s < SOMA_GROUPS.length; s++) {
      const { rate, fullHz } = SOMA_GROUPS[s];
      clip.data[base + AT.rates + s] = ((5 * i + s) % 21) / 17 * fullHz;
      readouts[rate] = clip.at(i, AT.rates + s);
    }
    glow.update(regions, i ? 1 / SAMPLE_HZ : 60, readouts);
    expected.set(scratch, i * parts);
  }
  glowSeries(clip, out, parts);
  assert.deepEqual(out, expected);
});

test("the frozen recording plays at quarter speed with the measured rates and glow, while the live ring wraps", () => {
  const { view, step, ui, rates, words, nerves, glow } = setup();
  const r = takeoff();
  view.open(r);
  assert.equal(view.at, -0.7, "0.30 seconds before the ball entered the recording");
  const timeline = view.accessItems().find((i) => i.id === "why-timeline")!;
  assert.deepEqual([timeline.min, timeline.value, timeline.max], [-30, -21, 60]);
  assert.equal(timeline.valueText, "0.70 seconds before the event.");
  step(1);
  assert.equal(view.at, -0.45, "one real second advances a quarter of a recorded second");
  assert.equal(view.why.action, "takeoff");
  assert.equal(view.hatched, true);
  assert.deepEqual(rates(), ["0", "0"]);
  assert.ok(["Tool", "Ball", "Sense", "Left eye", "Neurons", "DNp01", "Motor", "Hz", "Action", "Brain", "Body"].every((s) => words().includes(s)), words().join(" "));
  assert.match(view.summary, /Tool, Ball\. Sense, Left eye\. DNp01 neurons fired at up to 188 hertz/);
  assert.match(view.summary, /Flight motor neurons fired at up to 43 hertz\. Took off\. Wings held by the body/);
  assert.notEqual(glow, nerves.glow);
  assert.ok(glow.every((v) => !v));
  const draws = ui.atlas.draws;
  for (const p of ui.atlas.pages) p.uploaded();
  run(r, fly(), KEPT_SECONDS + 1);
  view.access({ id: "why-timeline", action: "value", value: 0 });
  step(1);
  assert.equal(view.playing, false);
  assert.equal(view.at, 0);
  assert.deepEqual(rates(), ["188", "3"]);
  assert.equal(view.accessItems().find((i) => i.id === "why-timeline")?.valueText, "At the event. DNp01 neurons, 188 hertz. Flight motor neurons, 3 hertz.");
  const peak = glow.slice();
  assert.ok(peak.some((v) => v > 0));
  assert.ok(nerves.glow.every((v) => !v));
  view.scrub(1);
  step();
  assert.equal(view.at, 2);
  assert.deepEqual(rates(), ["0", "43"]);
  assert.notDeepEqual(glow, peak);
  view.access({ id: "why-timeline", action: "value", value: 0 });
  assert.deepEqual(glow, peak, "scrubbing back reproduces exactly the same glow");
  view.togglePlayback();
  for (let i = 0; i < 900; i++) step();
  assert.equal(ui.atlas.draws, draws, "changing rates and playback controls reuse existing masks");
  for (const p of ui.atlas.pages) assert.ok(!p.full && !p.dirtyCount, "no atlas uploads in playback");
  view.open(r);
  assert.equal(view.eventCount, 0, "only opening again takes a new recording");
});

test("the same recorded sample drives anatomy, digits and timeline while playing or seeking either way", () => {
  const { view, step, rates, glow } = setup();
  const r = takeoff(), clip = new Clip();
  r.copyTo(clip);
  const series = new Float32Array(glow.length * clip.length);
  glowSeries(clip, series, glow.length);
  view.open(r);
  const check = () => {
    const sample = Math.round(view.at * SAMPLE_HZ + view.why.onset);
    const timeline = view.accessItems().find((i) => i.id === "why-timeline")!;
    assert.equal(timeline.value, sample - view.why.onset);
    assert.deepEqual(glow, series.subarray(sample * glow.length, (sample + 1) * glow.length));
    assert.deepEqual(rates(), view.why.groups.map((i) => String(Math.round(clip.at(sample, AT.rates + i)))));
  };
  for (let i = 0; i < 300; i++) {
    step();
    check();
  }
  const { bounds, track } = cardLayout(TV_FRAME);
  for (const offset of [60, 5.51, 5.49, -0.51, -0.49, -30, 0, 42.7]) {
    const share = (view.why.onset + offset - view.why.from) / (view.why.to - view.why.from - 1);
    assert.ok(view.seek(bounds.x + track.x + share * track.w, bounds.y + track.y));
    check();
  }
});

test("even a full phone atlas loads all changing masks with the chart", () => {
  const { ui, view, step, rates } = setup(true);
  view.open(takeoff());
  step();
  assert.ok(ui.atlas.stats.evicted > 0);
  assert.deepEqual(rates(), ["0", "0"]);
  const draws = ui.atlas.draws;
  for (const page of ui.atlas.pages) page.uploaded();
  view.access({ id: "why-timeline", action: "value", value: 0 });
  step();
  assert.deepEqual(rates(), ["188", "3"]);
  view.togglePlayback();
  for (let i = 0; i < 720; i++) step();
  assert.equal(ui.atlas.draws, draws);
  for (const page of ui.atlas.pages) assert.ok(!page.full && !page.dirtyCount);
});

test("only the first pass skips the quiet lead-in, and a single sample of firing reaches the display", () => {
  const { view, step, rates, glow, rings } = setup();
  const r = new Recorder(), f = fly();
  f.state.stats.rates.DNg12 = 0;
  run(r, f, 1.5);
  f.state.stats.rates.DNg12 = 32;
  run(r, f, 1 / SAMPLE_HZ);
  f.state.stats.rates.DNg12 = 0;
  f.intent.groom = 1;
  run(r, f, 3);
  view.open(r);
  assert.equal(view.at, -0.3, "no input, so cue the action");
  step(7.25 / SAMPLE_HZ * 4);
  assert.equal(rings(), 2, "two hollow locators, even for 26 DNg12 somata");
  assert.deepEqual(rates(), ["0"]);
  assert.ok(glow.every((v) => v === 0), "no interpolation of a future firing sample");
  step(0.75 / SAMPLE_HZ * 4);
  assert.equal(view.at, -1 / SAMPLE_HZ);
  assert.deepEqual(rates(), ["32"]);
  const peak = Math.max(...glow);
  assert.ok(peak > 0);
  step(4 / SAMPLE_HZ);
  assert.equal(view.at, 0);
  assert.deepEqual(rates(), ["0"]);
  assert.ok(Math.max(...glow) > 0 && Math.max(...glow) < peak, "the glow decays after the rate returns to zero");
  view.scrub(-1);
  assert.equal(view.at, -1);
  view.scrub(1);
  view.togglePlayback();
  assert.equal(view.at, -1, "a deliberate restart includes the whole run-up");
  step(12);
  assert.equal(view.at, 2);
  step(1.3);
  assert.equal(view.at, -1, "the automatic loop includes the whole run-up too");
});

test("pre-roll uses the latest matching stimulus, limited to what was recorded", () => {
  const { view } = setup();
  const r = new Recorder(), f = fly();
  run(r, f, 0.1);
  run(r, f, 0.1, TOOL.feather);
  view.open(r);
  assert.equal(view.at, -0.1, "no invented history before the first sample");
  run(r, f, 1.5);
  run(r, f, 0.1, TOOL.feather);
  run(r, f, 0.5);
  f.sensed.touchFrontRight = 0.6;
  run(r, f, 0.2, TOOL.feather);
  f.intent.groom = 1;
  run(r, f, 0.1, TOOL.feather);
  view.open(r);
  assert.equal(view.at, -0.5, "the second stroke in the window, not the first");
  f.intent.groom = 0;
  f.sensed.touchFrontRight = 0;
  run(r, f, 1.4, TOOL.feather);
  f.sensed.touchFrontRight = 0.7;
  run(r, f, 0.2, TOOL.feather);
  f.intent.groom = 1;
  run(r, f, 0.1, TOOL.feather);
  view.open(r);
  assert.equal(view.at, -0.5, "the held feather was already present, but touch rose in view");
  assert.match(view.summary, /Sense, Touch/);

  const world = new Recorder(), body = fly();
  run(world, body, 2);
  const eye = REGIONS.findIndex((region) => region.id === "lamina-left");
  body.regionRates[eye] = 0.4 * REGIONS[eye].fullHz;
  run(world, body, 0.3);
  body.jumped = true;
  run(world, body, 0.1);
  view.open(world);
  assert.equal(view.at, -0.6, "a visual rise can have no tool or gated body sense");
  assert.match(view.summary, /Sense, Left eye/);

  const weather = new Recorder(), insect = fly();
  run(weather, insect, 2);
  insect.sensed.wind = 0.8;
  run(weather, insect, 0.1);
  insect.sensed.wind = 0;
  run(weather, insect, 0.5);
  insect.sensed.wind = 0.6;
  run(weather, insect, 0.2);
  insect.intent.groom = 1;
  run(weather, insect, 0.1);
  view.open(weather);
  assert.equal(view.at, -0.5, "the second gust was weaker but more recent");
  assert.equal(view.summary, "Sense, Wind. Grooming.");
});

test("portrait rates sit beside the anatomy and the accessible slider follows the full scrub area", (t) => {
  const { view, step, ui, rates, words } = setup();
  const initial = uiPreferences.textScale;
  t.after(() => { uiPreferences.textScale = initial; });
  view.open(takeoff());
  view.access({ id: "why-timeline", action: "value", value: 0 });
  for (const scale of [1, 1.2]) {
    uiPreferences.textScale = scale;
    for (const width of [320, 393]) {
      const height = width === 320 ? 568 : 852;
      const frame = frameFor(width, height, undefined, true);
      const page = uiPageSize({ width: width * 2, height: height * 2 });
      ui.resize(frame.design.width, frame.design.height, width * 2, height * 2, page.width, page.height);
      view.layout(frame);
      step();
      const { bounds, track, field, seek } = cardLayout(frame);
      assert.ok(track.w >= field.w * 0.6, "room to see the curves and drag the playhead");
      assert.ok(field.y <= 124);
      const slider = view.accessItems().find((item) => item.id === "why-timeline")!;
      assert.deepEqual(slider.bounds, { ...seek, x: bounds.x + seek.x, y: bounds.y + seek.y });
      assert.equal(slider.value, 0);
      assert.deepEqual(rates(), ["188", "3"]);
      assert.ok(words().includes("Neurons") && words().includes("Sense"));
      for (const q of ui.quads) if (q instanceof Sprite && q.visible && q.image.name.startsWith("rewind:digit:")) {
        assert.ok(q.y >= 0 && q.y + q.h < field.y && q.x + q.w < bounds.w);
      }
      const draws = ui.atlas.draws;
      for (const p of ui.atlas.pages) p.uploaded();
      for (const fraction of [0, 1, 1 / 3]) {
        assert.ok(view.seek(bounds.x + track.x + fraction * track.w, bounds.y + track.y));
        step();
        assert.ok(Math.abs(view.at - (3 * fraction - 1)) < 1e-7);
      }
      assert.equal(ui.atlas.draws, draws);
      for (const p of ui.atlas.pages) assert.ok(!p.full && !p.dirtyCount);
    }
  }
});

test("a short landscape phone still names the neuron group at large type", (t) => {
  const { view, step, words } = setup();
  const initial = uiPreferences.textScale;
  t.after(() => { uiPreferences.textScale = initial; });
  uiPreferences.textScale = 1.2;
  view.layout(frameFor(568, 320, undefined, true));
  view.open(takeoff());
  step();
  assert.ok(words().includes("DNp01 neurons"));
  assert.ok(words().includes("Left eye") && words().includes("Take-off"));
});

test("a missing rate is distinct from a measured zero, and a missing response never invents an output", () => {
  const { view, step, rates, words, rings } = setup();
  const r = new Recorder(), f = fly();
  view.open(r);
  step();
  assert.equal(view.summary, "No recording yet.");
  assert.equal(view.playing, false);
  assert.deepEqual(view.accessItems().map((i) => i.id), ["why-summary", "why-exit"]);
  run(r, f, 5);
  view.open(r);
  assert.equal(view.summary, "No recent events.");
  assert.equal(view.at, 0);
  assert.equal(view.why.to - view.why.from, 3 * SAMPLE_HZ);
  run(r, f, 0.2, TOOL.feather);
  view.open(r);
  assert.equal(view.summary, "Tool, Feather.");
  assert.equal(view.at, -0.3);
  assert.equal(view.why.action, null);
  assert.equal(view.hatched, false);
  step();
  assert.deepEqual(rates(), []);
  assert.ok(!words().includes("Hz"));
  f.intent.feeding = true;
  run(r, f, 0.2);
  view.open(r);
  step();
  assert.equal(view.why.action, "feed", "the stand-in can report a real action");
  assert.equal(rings(), 0, "there is no neuron readout to highlight");
  assert.ok(!words().includes("Hz"));
  f.state.stats.rates.MN9 = 0;
  run(r, f, 0.2);
  view.open(r);
  step();
  assert.deepEqual(rates(), ["–"]);
  assert.ok(rings() > 0, "the measured neuron has a ring");
  view.togglePlayback();
  const stopped = () => view.accessItems().find((i) => i.id === "why-timeline")!.valueText!;
  assert.match(stopped(), /MN9 motor neurons, rate unavailable/);
  view.scrub(1);
  assert.deepEqual(rates(), ["0"]);
  assert.match(stopped(), /MN9 motor neurons, 0 hertz/);
  assert.match(view.summary, /MN9 motor neurons, 0 hertz/);
  assert.ok(!words().includes("Body"));
});

test("touch, event navigation and accessibility share the same selection and pause state", (t) => {
  const { view, step } = setup();
  const r = takeoff(), f = fly();
  const reduce = uiPreferences.reduceMotion;
  t.after(() => { uiPreferences.reduceMotion = reduce; });
  uiPreferences.reduceMotion = true;
  run(r, f, 0.5, TOOL.air);
  run(r, f, 0.7);
  view.open(r, true);
  step();
  assert.equal(view.eventCount, 2);
  assert.equal(view.eventIndex, 0);
  assert.equal(view.playing, false);
  assert.ok(!view.stepEvent(-1));
  const layout = cardLayout(TV_FRAME);
  const { bounds: b, track } = layout;
  const tap = (r: typeof layout.play) => view.tap(b.x + r.x + r.w / 2, b.y + r.y + r.h / 2);
  assert.ok(tap(layout.next));
  assert.equal(view.eventIndex, 1);
  assert.equal(view.summary, "Tool, Air.");
  assert.equal(view.at, -0.3);
  assert.ok(!view.stepEvent(1));
  assert.equal(view.accessItems().find((i) => i.id === "why-event")?.value, 2);
  assert.equal(view.accessItems().find((i) => i.id === "why-event")?.valueText, "2 of 2. Tool, Air.");
  assert.ok(tap(layout.prev));
  assert.equal(view.eventIndex, 0);
  assert.equal(view.at, -0.7);
  view.access({ id: "why-event", action: "value", value: 30 });
  assert.equal(view.eventIndex, 1);
  view.access({ id: "why-event", action: "value", value: 1 });
  assert.equal(view.eventIndex, 0);
  assert.ok(tap(layout.play));
  assert.equal(view.playing, true);
  assert.ok(view.seek(b.x + track.x + track.w / 2, b.y + track.y));
  assert.ok(Math.abs(view.at - 0.5) < 1e-8);
  assert.equal(view.playing, false);
  assert.equal(view.seek(b.x + track.x, b.y + 5), false);
  view.access({ id: "why-playback", action: "activate" });
  assert.equal(view.playing, true);
  view.access({ id: "why-timeline", action: "value", value: 1 });
  assert.equal(view.at, 1 / SAMPLE_HZ);
  assert.equal(view.playing, false);
  let exits = 0;
  view.onExit = () => { exits++; };
  tap(layout.close);
  view.access({ id: "why-exit", action: "activate" });
  assert.equal(exits, 2);
  view.update(DT, false);
  assert.deepEqual(view.accessItems(), []);
  assert.ok(!view.mesh.visible && !view.card.visible);
});

test("the dimmer has no cracks around the anatomy, even when a parent rounds up by half a pixel", () => {
  const { ui, view, step } = setup();
  view.open(takeoff());
  for (const frame of [frameFor(1280, 720), TV_FRAME, ...frames().map(([, f]) => f)]) {
    ui.resize(frame.design.width, frame.design.height, 1280, 720);
    view.layout(frame);
    step(1);
    const dim = ui.quads.filter((q) => q instanceof Scrim && !q.culled && q.parent?.parent === view.card);
    assert.equal(dim.length, 4);
    const [top, bottom, left, right] = dim;
    for (const side of [left, right]) {
      assert.ok(Math.abs(side.cy0 - top.cy1) < 1e-6);
      assert.ok(Math.abs(side.cy1 - bottom.cy0) < 1e-6);
    }
    for (const q of dim) {
      assert.ok(q.wy < q.cy0 && q.wy + q.h > q.cy1, "a hard clip covers the soft edge");
    }
  }
});
