import assert from "node:assert/strict";
import { test } from "node:test";
import { standInEyes } from "@fly/body";
import { createFly } from "@fly/fly";
import type * as THREE from "three";
import { CpuMeter, measureBudget, median } from "../../../scripts/cpuBudget.ts";
import { HISTORY_SAMPLES } from "../src/brain/meter.ts";
import { TV_FRAME } from "../src/display.ts";
import { EyesInset } from "../src/eyes/inset.ts";
import type { Eyes } from "../src/eyes/eyes.ts";
import { NervesPanel } from "../src/nerves/panel.ts";
import { StatsPanel, statsSlot } from "../src/stats/panel.ts";
import type { StatsState } from "../src/stats/panel.ts";
import { CornerDeck, waitFor } from "../src/ui/corners.ts";
import { hudLayout } from "../src/ui/layout.ts";

const DT = 1 / 60;
const FRAMES = 20_000;
const COMPOSITE = { width: 1280, height: 720 };

function panels() {
  const map = standInEyes();
  const eye = { map, light: { left: new Float32Array(map.left.directions.length / 3), right: new Float32Array(map.right.directions.length / 3) }, inUse: true, updates: 0 };
  const eyes = new EyesInset(eye as unknown as Eyes);
  const nerves = new NervesPanel(createFly().nerves);
  const stats = new StatsPanel();
  const hud = hudLayout(TV_FRAME);
  eyes.layout(TV_FRAME, hud, 1, COMPOSITE);
  nerves.layout(TV_FRAME, hud, 1, COMPOSITE);
  stats.layout(TV_FRAME, hud, 1, "both", COMPOSITE);
  const all = [eyes, nerves, stats];
  const deck = new CornerDeck();
  const state: StatsState = {
    spikes: 250_000, active: 90_000, speed: 1, head: 0, history: new Float32Array(HISTORY_SAMPLES),
    day: { date: "2026-11-30", walked: 50, meals: 1, takeOffs: 0, flown: 0, groomed: 0 },
    sensed: { loomLeft: 0, loomRight: 0, touch: 0, bumpLeft: 0, bumpRight: 0, wind: 0, sweet: 0, bitter: 0, water: 0, grounded: true, maleTaste: 0, wingbeat: 0 },
    brain: null,
  };
  const slot = statsSlot(stats.layoutNow, "show", "show");
  let frame = 0;
  const step = () => {
    if (frame % 6 === 0) eye.updates++;
    if (frame % 15 === 0) state.head = (state.head + 1) % HISTORY_SAMPLES;
    deck.update(DT, true, true, Math.floor(frame++ / 600));
    eyes.update(DT, waitFor("show", deck, 0, eyes, all), deck, 0.7);
    nerves.update(DT, waitFor("show", deck, 1, nerves, all), deck, 1, 0.7);
    stats.update(DT, waitFor("show", deck, slot, stats, all), deck, slot, 0.7, state);
  };
  const textures = all.map((panel, i) => (panel.mesh.material as THREE.ShaderMaterial).uniforms[i === 1 ? "uBackdrop" : "panel"].value as THREE.CanvasTexture);
  return { textures, step, eyes, nerves, stats };
}

test("the 720p lenses keep one mesh each and leave their glass alone as the pictures move", async (t) => {
  // Only the JavaScript submission work is timed. The canvas paints on the host.
  const gradient = { addColorStop() {} };
  const noop = () => {};
  const ctx = new Proxy({}, {
    get(_, k) {
      if (k === "createLinearGradient") return () => gradient;
      if (k === "measureText") return () => ({ width: 18 });
      if (k === "globalAlpha") return 1;
      return noop;
    },
  });
  const original = Object.getOwnPropertyDescriptor(globalThis, "document");
  Object.defineProperty(globalThis, "document", { configurable: true, value: { createElement: () => ({ width: 300, height: 150, getContext: () => ctx }) } });
  t.after(() => {
    if (original) Object.defineProperty(globalThis, "document", original);
    else Reflect.deleteProperty(globalThis, "document");
  });
  const { textures, step, eyes, nerves, stats } = panels();
  for (let i = 0; i < 2000; i++) step();
  const versions = textures.map((texture) => texture.version);
  const measured = await measureBudget(t, () => {
    const times: number[] = [], references: number[] = [];
    for (let pass = 0; pass < 5; pass++) {
      const meter = new CpuMeter();
      for (let lap = 0; lap < 4; lap++) {
        for (let frame = 0; frame < FRAMES / 4; frame++) step();
        meter.lap();
      }
      times.push(meter.ms / FRAMES);
      references.push(...meter.references);
    }
    return { value: median(times), references, samples: [times] };
  });
  assert.equal(eyes.mesh.geometry.groups.length, 0);
  assert.equal(nerves.mesh.geometry.groups.length, 0);
  assert.equal(stats.mesh.geometry.groups.length, 0);
  assert.equal(textures[0].version, versions[0], "the eyes change the facet light buffer, leaving their glass alone");
  assert.equal(textures[1].version, versions[1], "the nervous system changes its glow, leaving its glass alone");
  if (measured === undefined) return;
  console.log(`  corner lenses: ${(measured * 1000).toFixed(2)} M5 Pro CPU µs a frame`);
  assert.ok(measured < 0.009, `${measured.toFixed(4)} M5 Pro CPU ms a frame, budget 0.009`);
});
