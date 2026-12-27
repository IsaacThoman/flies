// What the brain costs on the real connectome (skipped without it: npm run
// brain:fetch), in M5 Pro CPU time (scripts/cpuBudget.ts says why, and why npm
// test runs this alone).

import assert from "node:assert/strict";
import { existsSync } from "node:fs";
import { test } from "node:test";
import { CpuMeter, measureBudget, median, scaleCpuMs } from "../../../scripts/cpuBudget.ts";
import type { CpuReference } from "../../../scripts/cpuBudget.ts";
import { DEFAULT_CONNECTOME_PATH, readConnectomeFile } from "./node.ts";
import { FlyBrain } from "./runtime.ts";
import { RESTING_SENSES } from "./types.ts";
import type { BrainSenses } from "./types.ts";

const skip = existsSync(DEFAULT_CONNECTOME_PATH) ? false : `no ${DEFAULT_CONNECTOME_PATH}; run npm run brain:pack`;
const connectome = skip ? undefined : readConnectomeFile();
const TICK = 16;
const FULL: BrainSenses = { loomLeft: 1, loomRight: 1, touch: 1, bumpLeft: 1, bumpRight: 1, wind: 1, sweet: 1, grounded: false, maleTaste: 1, wingbeat: 1, bitter: 1, water: 1, legsLeft: 1, legsRight: 1, odor: { left: [1, 1, 1, 1, 1], right: [1, 1, 1, 1, 1] } };
const SAMPLES = 5;

// Full drive walks synapse rows across tens of megabytes. The small default
// reference stays in cache even when those rows do not.
const referenceTable = new Float32Array(1 << 23);
const fullReference: CpuReference = {
  // Median reference CPU milliseconds interleaved with full drive on an M5 Pro.
  m5ProMs: 7.9,
  load() {
    let seed = 7;
    let sum = 0;
    // The window spans brief runner stalls that can dominate a shorter reference.
    for (let i = 0; i < 2_700_000; i++) {
      // Integer multiplication keeps all 32 bits of the generator's state.
      seed = (Math.imul(seed, 1103515245) + 12345) >>> 0;
      const index = seed >>> 9;
      sum += referenceTable[index];
      referenceTable[index] = sum * 1e-9;
    }
    referenceTable[0] = sum;
  },
};

const run = (b: FlyBrain, ms: number, senses: BrainSenses, meter?: CpuMeter) => {
  for (let t = 0; t < ms; t += TICK) {
    b.tick(TICK, senses);
    // About 25 M5 Pro milliseconds a lap at rest.
    if (meter && (t / TICK) % 16 === 15) meter.lap();
  }
};

/** M5 Pro CPU seconds per simulated second over 2 s under these senses, after 1 s of them. */
const cost = (b: FlyBrain, senses: BrainSenses, reference?: CpuReference) => {
  run(b, 1000, senses);
  const meter = new CpuMeter(reference);
  run(b, 2048, senses, meter);
  return { ms: meter.ms / 2048, rawMs: meter.rawMs / 2048, references: meter.references };
};

test("it builds and runs within its cost bounds", { skip }, async (t) => {
  // Warm both the reference and the paths that first run under full drive.
  for (let i = 0; i < 40; i++) fullReference.load();
  for (let i = 0; i < SAMPLES; i++) {
    const brain = new FlyBrain(connectome!, { seed: 1 });
    run(brain, 1000, RESTING_SENSES);
    if (i === SAMPLES - 1) run(brain, 2048, FULL);
  }
  // Each sample is a new brain with the same seed through the same senses, so
  // they all do the same work and differ only in the machine's noise.
  const samples = await measureBudget(t, () => {
    const measured = Array.from({ length: SAMPLES }, () => {
      const meter = new CpuMeter();
      const b = new FlyBrain(connectome!, { seed: 1 });
      meter.lap();
      const rest = cost(b, RESTING_SENSES);
      const full = cost(b, FULL, fullReference);
      // The build is one lap, so its two references alone would let one outlier halve or double it.
      const references = [...meter.references, ...rest.references];
      return { build: { ms: scaleCpuMs(meter.rawMs, references), rawMs: meter.rawMs }, rest, full, references };
    });
    // Judge the full reference at the same granularity as the full-drive cost.
    // Its per-window median sets the scale, so brief stalls in one lap cannot
    // move the scale or invalidate the other laps in the window.
    const fullReferences = measured.map((s) => median([...s.full.references]));
    // The build's own spread is left out: its fastest is what counts, and noise can only slow the others.
    return {
      value: measured,
      references: measured.flatMap((s) => s.references),
      extraReferences: [{ references: fullReferences, m5ProMs: fullReference.m5ProMs }],
      samples: (["rest", "full"] as const).map((key) => measured.map((s) => s[key].ms)),
    };
  });
  if (!samples) return;
  const of = (key: "rest" | "full") => ({ ms: median(samples.map((s) => s[key].ms)), rawMs: median(samples.map((s) => s[key].rawMs)) });
  // Noise only adds to a build's time, and a build is one lap with no reference inside it to follow a burst: the fastest of them.
  const built = { ms: Math.min(...samples.map((s) => s.build.ms)), rawMs: Math.min(...samples.map((s) => s.build.rawMs)) };
  const rest = of("rest");
  const full = of("full");
  const fullReferenceMs = median(samples.flatMap((s) => s.full.references));
  console.log(`  M5 Pro CPU (here): build ${built.ms.toFixed(0)} ms (${built.rawMs.toFixed(0)}), rest ${rest.ms.toFixed(3)} s/s (${rest.rawMs.toFixed(3)}), everything at once ${full.ms.toFixed(3)} s/s (${full.rawMs.toFixed(3)}); fastest build and median of ${SAMPLES}, full reference ${fullReferenceMs.toFixed(2)} ms`);
  // Full drive, including odour, costs about 0.38 s/s on a quiet M5 Pro.
  assert.ok(built.ms < 250, `built in ${built.ms.toFixed(0)} M5 Pro CPU ms; budget 250`);
  assert.ok(rest.ms < 0.16, `${rest.ms.toFixed(3)} M5 Pro CPU s per simulated second at rest; budget 0.16`);
  const fullBudget = 0.5;
  assert.ok(full.ms < fullBudget, `${full.ms.toFixed(3)} M5 Pro CPU s per simulated second with everything at once; budget ${fullBudget}`);
});
