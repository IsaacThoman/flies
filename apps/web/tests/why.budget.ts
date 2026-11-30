// What Why? costs, in M5 Pro CPU time (scripts/cpuBudget.ts says why, and why
// npm test runs this alone): keeping the followed fly's last six seconds, which
// it does every frame whether anyone asks or not, and, once when it is asked
// for, copying them out, picking what to show and working out the glow of every
// part through them. The Apple TV has no JIT and pays roughly 16 times this.

import assert from "node:assert/strict";
import { test } from "node:test";
import { REGIONS, REGION_RATE_NAMES } from "@fly/brain";
import { createIntent } from "@fly/body";
import { createFly, NERVE_PARTS, SOMA_GROUPS } from "@fly/fly";
import { UiLayer } from "@fly/ui";
import { CpuMeter, measureBudget, median } from "../../../scripts/cpuBudget.ts";
import { TV_FRAME } from "../src/display.ts";
import { hudLayout } from "../src/ui/layout.ts";
import { explain } from "../src/why/pick.ts";
import { CAPACITY, Clip, Recorder } from "../src/why/recorder.ts";
import type { Recorded } from "../src/why/recorder.ts";
import { ReplayView, glowSeries } from "../src/why/replay.ts";

const DT = 1 / 60;
const FRAMES = 120_000;
const SAMPLES = 5;
const PARTS = Math.ceil(NERVE_PARTS.length / 4) * 4;

/** A fly whose brain and senses move every frame, as a living one's do, walking and turning now and then. */
function living(): Recorded & { tick(i: number): void } {
  const rates: Record<string, number> = {};
  for (const name of REGION_RATE_NAMES) rates[name] = 0;
  for (const g of SOMA_GROUPS) rates[g.rate] = 0;
  const f = {
    regionRates: new Float32Array(REGIONS.length),
    state: { command: { walk: 0, turn: 0, back: 0, escape: 0, wings: 0, groom: 0, feed: 0, sing: 0, lean: 0 }, stats: { simMs: 0, wallMs: 0, spikes: 0, active: 0, rates } },
    sensed: { loomLeft: 0, loomRight: 0, touch: 0, bumpLeft: 0, bumpRight: 0, wind: 0, sweet: 0, bitter: 0, water: 0, grounded: true, maleTaste: 0, wingbeat: 0, hunger: 0.6 },
    intent: { ...createIntent(), live: true },
    onFeet: true,
    jumped: false,
    /** Cheap, beside the recording it feeds: a region, the rates, the commands and the senses change a little each frame. */
    tick(i: number) {
      const k = (i % 60) / 60;
      f.regionRates[i % REGIONS.length] = 2 + k;
      rates.DNg100 = 10 + 20 * k;
      rates.DNp01 = i % 600 === 300 ? 180 : 3;
      const c = f.state.command;
      c.walk = 0.2 + 0.3 * k;
      c.turn = 0.6 * k - 0.3;
      c.escape = i % 600 === 300 ? 0.8 : 0.05;
      f.sensed.loomRight = i % 600 > 280 && i % 600 < 300 ? 0.6 : 0;
      f.sensed.wind = 0.1 * k;
      f.intent.walking = c.walk > 0.3;
      f.intent.yawRate = -c.turn * 3;
      f.jumped = i % 600 === 300;
    },
  };
  return f;
}

/**
 * The followed fly recorded, its first minute and a half kept unmeasured. Each `sample` keeps FRAMES more, on
 * from the last, and returns ms of this thread's CPU a frame, as an M5 Pro would spend it: a frame costs a fifth
 * of a microsecond, so a sample needs tens of thousands of them to be milliseconds of work, and a new recorder
 * each sample would leave garbage whose collection fell inside the next.
 */
function recording() {
  const recorder = new Recorder();
  const fly = living();
  let at = 0;
  const run = (n: number) => {
    for (let i = 0; i < n; i++, at++) {
      fly.tick(at);
      recorder.record(DT, fly);
    }
  };
  run(6_000);
  const sample = () => {
    const meter = new CpuMeter();
    for (let lap = 0; lap < 4; lap++) {
      run(FRAMES / 4);
      meter.lap();
    }
    return { ms: meter.ms / FRAMES, raw: meter.rawMs / FRAMES, references: meter.references };
  };
  return { recorder, sample };
}

test("keeping the last six seconds costs a fraction of a microsecond of JavaScript a frame", async (t) => {
  const recorded = recording();
  recorded.sample();
  const measured = await measureBudget(t, () => {
    const samples = Array.from({ length: SAMPLES }, recorded.sample);
    return { value: { ms: median(samples.map((s) => s.ms)), raw: median(samples.map((s) => s.raw)) }, references: samples.flatMap((s) => s.references), samples: [samples.map((s) => s.ms)] };
  });
  if (!measured) return;
  console.log(`  recording: ${(measured.ms * 1000).toFixed(2)} M5 Pro CPU µs a frame (${(measured.raw * 1000).toFixed(2)} here) with a JIT`);
  // 0.18 µs on an M5 Pro, ticking the made-up fly included (Node 26): about 3 µs a frame on the Apple TV.
  assert.ok(measured.ms < 0.00032, `${(measured.ms * 1000).toFixed(2)} M5 Pro CPU µs a frame; budget 0.32`);
});

test("asking Why? (copying the six seconds out, picking, and the glow of every part through them) costs well under a frame", async (t) => {
  const { recorder } = recording();
  const clip = new Clip();
  const series = new Float32Array(CAPACITY * PARTS);
  // Each sample tens of milliseconds of asking, after as many unmeasured, so neither the JIT nor one burst decides it.
  const asks = 200;
  const ask = () => {
    recorder.copyTo(clip);
    explain(clip);
    glowSeries(clip, series, PARTS);
  };
  for (let i = 0; i < asks; i++) ask();
  const measured = await measureBudget(t, () => {
    const times: number[] = [];
    const references: number[] = [];
    for (let s = 0; s < SAMPLES; s++) {
      const meter = new CpuMeter();
      // A lap every 40, so the samples have 30 references beside them and one slow one moves none of their percentiles.
      for (let i = 0; i < asks; i++) {
        ask();
        if (i % 40 === 39) meter.lap();
      }
      times.push(meter.ms / asks);
      references.push(...meter.references);
    }
    return { value: median(times), references, samples: [times] };
  });
  if (measured === undefined) return;
  assert.equal(clip.length, CAPACITY);
  assert.equal(explain(clip).action, "takeoff");
  console.log(`  asking: ${(measured * 1000).toFixed(0)} M5 Pro CPU µs`);
  // 0.16 ms on an M5 Pro (Node 26): under 3 ms on the Apple TV, once, when the player chooses Why?.
  assert.ok(measured < 0.28, `${(measured * 1000).toFixed(0)} M5 Pro CPU µs; budget 280`);
});

test("720p replay moves the timeline and signals without repainting the readings or the anatomy", async (t) => {
  // The host paints the canvas and uploads only these atlas rectangles.
  const noop = () => {};
  const gradient = { addColorStop: noop };
  const measureText = () => ({ width: 20 });
  const createLinearGradient = () => gradient;
  const ctx = new Proxy({ measureText, createLinearGradient }, {
    get(target, key) { return Reflect.get(target, key) ?? noop; },
  }) as unknown as CanvasRenderingContext2D;
  const make = (width: number, height: number) => ({ width, height, getContext: () => ctx });
  const browser = Object.getOwnPropertyDescriptor(globalThis, "document");
  Object.defineProperty(globalThis, "document", { configurable: true, value: { createElement: () => make(300, 150) } });
  t.after(() => {
    if (browser) Object.defineProperty(globalThis, "document", browser);
    else Reflect.deleteProperty(globalThis, "document");
  });

  const { recorder } = recording();
  const ui = new UiLayer(make);
  ui.resize(TV_FRAME.design.width, TV_FRAME.design.height, 1280, 720);
  ui.legacy.visible = false;
  const view = new ReplayView(createFly().nerves, ui);
  view.layout(TV_FRAME, hudLayout(TV_FRAME));
  view.open(recorder);
  const step = () => {
    view.update(DT, true);
    ui.update(DT);
  };
  const still = ui.atlas.images.find((image) => image.name === "why:readings")!;
  const rates = ui.atlas.images.find((image) => image.name === "why:rates")!;
  const clock = ui.atlas.images.find((image) => image.name === "why:time")!;
  step();
  const start = view.at;
  const summaryDraws = still.draws;
  const summaryClockDraws = clock.draws;
  for (let i = 0; i < 30; i++) step();
  assert.ok(view.at > start, "the summary plays without a numeric clock");
  assert.equal(clock.draws, summaryClockDraws, "the summary never repaints the hidden clock");
  assert.equal(still.draws, summaryDraws, "the summary never repaints its static card");
  view.toggleDetails();
  const frames = 12_000;
  for (let i = 0; i < 2_000; i++) step();
  const draws = still.draws;
  const ms = await measureBudget(t, () => {
    const times: number[] = [], references: number[] = [];
    for (let s = 0; s < SAMPLES; s++) {
      const meter = new CpuMeter();
      for (let lap = 0; lap < 4; lap++) {
        for (let i = 0; i < frames / 4; i++) step();
        meter.lap();
      }
      times.push(meter.ms / frames);
      references.push(...meter.references);
    }
    return { value: median(times), references, samples: [times] };
  });
  assert.equal(still.draws, draws, "playback never repaints the large static card");
  assert.ok(clock.draws > 1, "seconds update as the replay plays");
  assert.ok(rates.pw * rates.ph + clock.pw * clock.ph < 32_000, "only the figures can upload during playback");
  if (ms === undefined) return;
  console.log(`  replay: ${(ms * 1000).toFixed(2)} M5 Pro CPU µs a frame`);
  assert.ok(ms < 0.015, `${(ms * 1000).toFixed(2)} M5 Pro CPU µs a frame; budget 15`);
});
