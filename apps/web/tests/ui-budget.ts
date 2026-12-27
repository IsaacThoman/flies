// The UI mostly follows object references and packs small, hot buffers. The
// default reference's dependent random table reads give that work the wrong
// scaling on hosted Macs. Keep this reference independent of the game so a
// regression in the measured UI cannot make its own calibration slower.
import assert from "node:assert/strict";
import { CpuMeter, measureBudget, median, watchOthers } from "../../../scripts/cpuBudget.ts";
import type { CpuReference } from "../../../scripts/cpuBudget.ts";

// Different property layouts keep the object walk polymorphic like a layer
// containing groups, controls, glass, text and icons.
type Shape = {
  x: number; y: number; w: number; h: number;
  dx: number; target: number; opacity: number; tone: number;
  wx: number; wy: number; alpha: number;
  kind: number; visible: boolean; parent: Shape | null;
};

function shape(i: number, parent: Shape | null): Shape {
  const motion = { dx: 0.25, target: 1.1, opacity: 0.95, tone: 0.8 };
  const world = { wx: 0.5, wy: 0.75, alpha: 0.9 };
  const bounds = { x: i % 16 * 32 + 0.25, y: (i >> 4) * 24 + 0.75, w: 31, h: 23 };
  const draw = { kind: i % 6, visible: i % 9 !== 0, parent };
  switch (draw.kind) {
    case 0: return { ...motion, ...bounds, ...world, ...draw };
    case 1: return { ...bounds, ...motion, ...world, ...draw };
    case 2: return { ...world, ...motion, ...bounds, ...draw };
    case 3: return { ...draw, ...bounds, ...world, ...motion };
    case 4: return { ...motion, ...draw, ...bounds, ...world };
    default: return { ...bounds, ...world, ...draw, ...motion };
  }
}

const parents = Array.from({ length: 8 }, (_, i) => shape(i, null));
const shapes = parents.concat(Array.from({ length: 120 }, (_, i) => shape(i, parents[i % parents.length])));
const instances = new Float32Array(shapes.length * 8);

function load() {
  for (let frame = 0; frame < 420; frame++) {
    const parent = parents[frame % parents.length];
    parent.target = frame & parents.length ? 1.1 : 0.9;
    let o = 0;
    for (let i = 0; i < shapes.length; i++) {
      const q = shapes[i];
      if (!q.visible) continue;
      const p = q.parent;
      q.dx += (q.target - q.dx) * 0.1;
      q.wx = q.x + q.dx + (p?.wx ?? 0);
      q.wy = q.y + (p?.wy ?? 0);
      q.alpha = q.opacity * (p?.alpha ?? 1);
      if (q.kind === 0) continue;
      instances[o++] = q.wx;
      instances[o++] = q.wy;
      instances[o++] = q.w;
      instances[o++] = q.h;
      instances[o++] = q.alpha * q.tone;
      instances[o++] = q.kind;
      instances[o++] = q.wx + q.w;
      instances[o++] = q.wy + q.h;
    }
  }
}

// Run this file directly on an idle M5 Pro to recalibrate after a Node change.
const reference: CpuReference = { load, m5ProMs: 4.6 };

const SAMPLES = 5;
const LAPS = 8;
type Context = Parameters<typeof measureBudget>[0];

/** Each lap is long enough to time hot work, with calibrations interleaved through the sample. */
export async function measureUi(t: Context, frame: () => void, frames: number, label: string) {
  const framesPerLap = frames / LAPS;
  assert.ok(Number.isInteger(framesPerLap) && framesPerLap > 0, "UI samples must divide into whole laps");
  for (let i = 0; i < 30; i++) load();
  return measureBudget(t, () => {
    const times: number[] = [];
    const raw: number[] = [];
    const references: number[] = [];
    for (let s = 0; s < SAMPLES; s++) {
      const meter = new CpuMeter(reference);
      for (let lap = 0; lap < LAPS; lap++) {
        for (let i = 0; i < framesPerLap; i++) frame();
        meter.lap();
      }
      times.push(meter.ms / frames);
      raw.push(meter.rawMs / frames);
      references.push(...meter.references);
    }
    const value = median(times);
    t.diagnostic(`${label}: ${value.toFixed(5)} M5 Pro CPU ms per frame (${median(raw).toFixed(5)} raw, samples ${Math.min(...times).toFixed(5)}–${Math.max(...times).toFixed(5)}, reference ${median(references).toFixed(2)} ms)`);
    return { value, references, m5ProMs: reference.m5ProMs, samples: [times] };
  });
}

if (import.meta.main) {
  for (let i = 0; i < 30; i++) load();
  const others = watchOthers();
  const meter = new CpuMeter(reference);
  for (let i = 0; i < 100; i++) meter.lap();
  console.log(`UI reference: ${median([...meter.references]).toFixed(3)} CPU ms here (median of 101, ${others().toFixed(2)} other cores busy)`);
}
