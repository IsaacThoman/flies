// What an animated menu costs a frame in M5 Pro CPU time (see scripts/cpuBudget.ts):
// stepping transitions and packing the GPU's instances after the atlas is warm.
// Pointer queries are measured separately because the Apple TV has no pointer.
// It has no JIT either and pays roughly 16 times the desktop JavaScript cost.

import assert from "node:assert/strict";
import { test } from "node:test";
import { FocusRing, Glass, Group, UiLayer } from "@fly/ui";
import { CpuMeter, measureBudget, median } from "../../../scripts/cpuBudget.ts";
import { blankCanvas } from "./canvas.ts";

const DT = 1 / 60;
const CARDS = 48;
const COLUMNS = 8;
const QUERIES = 60;
const SAMPLES = 5;

function menu() {
  const layer = new UiLayer((width, height) => ({ width, height, getContext: blankCanvas }));
  layer.resize(854, 480, 854, 480);
  const panel = layer.add(new Group().place(40, 40, 744, 368));
  panel.clipChildren = true;
  layer.add(new Glass().place(0, 0, panel.w, panel.h), panel);
  const icon = layer.icon("icon", 16, 16, (g, w, h) => g.fillRect(0, 0, w, h));
  const cards = Array.from({ length: CARDS }, (_, i) => {
    const card = layer.card(`tile-${i}`, 76, 44, (g, w, h, hits) => {
      g.fillRect(0, 0, w, h);
      hits.add("tile", 0, 0, w, h, i);
    }, panel).place(16 + (i % COLUMNS) * 90, 16 + Math.floor(i / COLUMNS) * 56, 76, 44);
    card.motion().scale.tune(0.38, 0.55);
    layer.sprite(icon, card).place(8, 14, 16, 16);
    return card;
  });
  const first = cards[0];
  const ring = layer.add(new FocusRing(), panel).focus(first.x, first.y, first.w, first.h, 8, true);
  layer.update(0);
  assert.equal(layer.count, 2 * CARDS + 3);
  assert.equal(layer.atlas.draws, CARDS + 1);
  for (const page of layer.atlas.pages) page.uploaded();

  let at = 0;
  let focused = 0;
  let found = 0;
  const points = Array.from({ length: QUERIES }, (_, i) => ({
    x: panel.x + (i < CARDS ? cards[i].x + 38 : 4),
    y: panel.y + cards[i % CARDS].y + 22,
  }));

  return {
    frame() {
      if (at++ % 20 === 0) {
        focused = (focused + 13) % CARDS;
        const card = cards[focused];
        ring.focus(card.x, card.y, card.w, card.h, 8);
        const shift = at % 40 === 1 ? 1 : -1;
        for (const card of cards) {
          const motion = card.motion();
          motion.dx.to(shift * 4);
          motion.dy.to(shift * 2);
          motion.scale.to(1 + shift * 0.06);
        }
      }
      layer.update(DT);
    },
    queries() {
      for (const { x, y } of points) if (layer.hitAt(x, y, 3)) found++;
    },
    found: () => found,
    checkAtlas() {
      assert.equal(layer.atlas.draws, CARDS + 1, "motion keeps the same painted atlas");
      for (const page of layer.atlas.pages) {
        assert.equal(page.full, false);
        assert.equal(page.dirtyCount, 0);
      }
    },
  };
}

async function measureFrames(t: Parameters<typeof measureBudget>[0], frame: () => void, frames: number) {
  // Warm the same layer the samples use so setup and initial instance growth stay outside the timing.
  for (let i = 0; i < 2_000; i++) frame();
  return measureBudget(t, () => {
    const times: number[] = [];
    const references: number[] = [];
    for (let s = 0; s < SAMPLES; s++) {
      const meter = new CpuMeter();
      for (let lap = 0; lap < 4; lap++) {
        for (let i = 0; i < frames / 4; i++) frame();
        meter.lap();
      }
      times.push(meter.ms / frames);
      references.push(...meter.references);
    }
    return { value: median(times), references, samples: [times] };
  });
}

test("an animated 48-card menu costs little JavaScript a frame and keeps its atlas clean", async (t) => {
  const ui = menu();
  const ms = await measureFrames(t, ui.frame, 6_400);
  ui.checkAtlas();
  if (ms === undefined) return;
  console.log(`  animated menu: ${ms.toFixed(4)} M5 Pro CPU ms a frame`);
  // Provisional baseline: 0.021 ms on the shared host while CPU-contended.
  assert.ok(ms < 0.035, `${ms.toFixed(4)} M5 Pro CPU ms a frame; budget 0.035`);
});

test("60 pointer queries across a 48-card menu fit comfortably in one frame", async (t) => {
  const ui = menu();
  for (let i = 0; i < 8; i++) ui.frame();
  ui.queries();
  assert.equal(ui.found(), CARDS, "queries include hits and misses");
  const ms = await measureFrames(t, ui.queries, 3_200);
  if (ms === undefined) return;
  console.log(`  60 pointer queries: ${ms.toFixed(4)} M5 Pro CPU ms a frame`);
  // Provisional baseline: 0.025 ms on the shared host while CPU-contended.
  assert.ok(ms < 0.042, `${ms.toFixed(4)} M5 Pro CPU ms a frame; budget 0.042`);
});
