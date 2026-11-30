import assert from "node:assert/strict";
import { test } from "node:test";
import { Kit, UiLayer } from "@fly/ui";
import { CpuMeter, measureBudget, median } from "../../../scripts/cpuBudget.ts";
import { TV_FRAME } from "../src/display.ts";
import { FlyBook } from "../src/ui/fly-book.ts";
import type { FlyBookSnapshot } from "../src/ui/fly-book.ts";
import { NameCard } from "../src/ui/shell/name-card.ts";
import { blankCanvas } from "./canvas.ts";

const DT = 1 / 60;
const FRAMES = 6_400;
const SAMPLES = 5;

test("the TV fly book keeps its portrait on the atlas within the UI frame budget", async (t) => {
  const make = (width: number, height: number) => ({ width, height, getContext: blankCanvas });
  const layer = new UiLayer(make);
  layer.resize(854, 480, 1280, 720);
  layer.legacy.visible = false;
  const kit = new Kit(layer, make);
  new NameCard(kit, null);
  const book = new FlyBook(kit, null, { close() {}, rename() {}, follow() {}, rest() {}, add() {} });
  const snapshot: FlyBookSnapshot = {
    flies: [{ slot: 0, name: "Clover", born: Date.now() - 3 * 86400_000, mirrored: false, colour: "#ffd21f", followed: true }],
    home: "Picnic",
    maxFlies: 3,
    met: [],
    links: [],
    needs: null,
    today: null,
    readings: null,
  };
  const frame = () => {
    book.update(DT, TV_FRAME, snapshot);
    layer.update(DT);
  };
  book.open(0);
  for (let i = 0; i < 120; i++) frame();
  const portraits = layer.atlas.images.filter((image) => image.name.startsWith("fly:portrait:"));
  assert.equal(portraits.length, 2, "Arrival, the profile and the roster share one picture per orientation");
  assert.ok(portraits.every((image) => image.draws === 1));
  const draws = layer.atlas.draws;
  const ms = await measureBudget(t, () => {
    const times: number[] = [];
    const references: number[] = [];
    for (let s = 0; s < SAMPLES; s++) {
      const meter = new CpuMeter();
      for (let lap = 0; lap < 4; lap++) {
        for (let i = 0; i < FRAMES / 4; i++) frame();
        meter.lap();
      }
      times.push(meter.ms / FRAMES);
      references.push(...meter.references);
    }
    const value = median(times);
    t.diagnostic(`Fly book profile and portrait: ${value.toFixed(4)} M5 Pro CPU ms per frame`);
    return { value, references, samples: [times] };
  });
  assert.equal(layer.atlas.draws, draws, "an open profile performs no atlas repaints");
  if (ms === undefined) return;
  assert.ok(ms < 0.071, `${ms.toFixed(4)} M5 Pro CPU ms a frame; budget 0.071`);
});
