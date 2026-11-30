// The CPU cost of animating a TV-sized kit screen after its atlas is warm.
import assert from "node:assert/strict";
import { test } from "node:test";
import {
  Carousel, COLOR, Gauge, GLASS, Grid, IconBubble, Kit, ListRow, Panel, Slider,
  Sparkle, Stepper, Surface, Tile, Toast, Toggle, UiLayer, press,
} from "@fly/ui";
import type { IconId, KitButton, ToastOptions } from "@fly/ui";
import { CpuMeter, measureBudget, median } from "../../../scripts/cpuBudget.ts";
import { blankCanvas } from "./canvas.ts";

const DT = 1 / 60;
const FRAMES = 6_400;
const SAMPLES = 5;
const ICONS = ["food-sugar", "food-honey", "food-water", "food-berry", "food-coffee", "food-banana", "food-jam", "food-laced"] as const;
const FOODS = ICONS.map((icon) => ({ id: icon, icon, label: icon.slice(5) }));
const WELCOME: ToastOptions = { icon: "clock-away", icons: ["need-hungry", "need-sleepy"] };
const FOCUS_STEPS: readonly KitButton[] = [
  "right", "right", "right", "down", "left", "left", "left", "down",
  "right", "right", "right", "up", "up", "left", "left", "left",
];
const NEEDS: readonly [IconId, string][] = [
  ["need-hungry", COLOR.hunger], ["need-thirsty", COLOR.thirst], ["need-crop", COLOR.crop], ["need-sleepy", COLOR.sleep],
];

function screen() {
  const make = (width: number, height: number) => ({ width, height, getContext: blankCanvas });
  const layer = new UiLayer(make);
  layer.resize(854, 480, 854, 480);
  const kit = new Kit(layer, make);
  const surface = new Surface(kit, "kit-budget");
  layer.legacy.visible = false;
  const panel = new Panel(surface, "controls", { title: "Controls" }).place(22, 65, 290, 350);
  const toggle = new Toggle(surface, "toggle", { label: "Hints", value: true }, panel.root);
  const slider = new Slider(surface, "slider", { label: "Light", min: 0, max: 1, step: 0.01, value: 0.7 }, panel.root);
  const rows = [
    new ListRow(surface, "flies", { label: "Flies", value: "1", icon: "home-fly" }, panel.root),
    new ListRow(surface, "settings", { label: "Settings", chevron: true, icon: "home-settings" }, panel.root),
    new ListRow(surface, "place", { label: "Place", chevron: true, icon: "home-places" }, panel.root),
    toggle,
    new Stepper(surface, "stepper", { label: "View", choices: ["Close", "Wide"], index: 1 }, panel.root),
    slider,
  ];
  for (let i = 0; i < rows.length; i++) rows[i].place(16, panel.top + i * 45, 258, 38);
  const grid = new Grid(surface, "tiles", {
    count: 12, columns: 4, rows: 3, gap: 14,
    cell: (i, parent) => {
      const item = FOODS[i % FOODS.length];
      return new Tile(surface, `tile:${i}`, { icon: item.icon, label: item.label }, parent);
    },
  }).place(324, 82, 332, 255);
  const bubbles = ICONS.map((icon, i) => new IconBubble(surface, `bubble:${i}`, { icon, jelly: i === 0, tint: i === 0 ? GLASS.jelly : GLASS.body })
    .place(362 + i * 56, 22, 42, 42));
  const gauges = NEEDS.map(([icon, color], i) => new Gauge(surface, icon, { icon, color, value: 0.16 * (i + 1) })
    .place(668, 110 + i * 50, 160, 44));
  const carousel = new Carousel(surface, "carousel", { items: FOODS, index: 2, visible: 2 }).place(350, 367, 300, 64);
  const toast = new Toast(kit, "welcome");
  toast.layout(854, 480, { left: 656, top: 336, right: 18, bottom: 0 });
  const sparkle = new Sparkle(kit);
  toast.show(WELCOME);
  surface.focusOn(grid.cells[0]);
  surface.showFocus(true);
  layer.update(0);

  let nextFrame = 0;
  let nextFocus = 0;
  let carouselRight = true;
  return {
    layer,
    surface,
    frame() {
      const at = nextFrame++;
      if (at % 20 === 0) surface.press(FOCUS_STEPS[nextFocus++ % FOCUS_STEPS.length]);
      if (at % 33 === 0) {
        if (carousel.index === 0) carouselRight = true;
        else if (carousel.index === FOODS.length - 1) carouselRight = false;
        carousel.arrow(carouselRight ? "right" : "left", false);
      }
      if (at % 42 === 0) {
        for (const gauge of gauges) gauge.value = 1 - gauge.value;
        toggle.value = !toggle.value;
        slider.value = 1 - slider.value;
        for (const bubble of bubbles) press(bubble.root);
      }
      if (at % 96 === 0) sparkle.burst(742, 420, 20);
      if (at % 180 === 0) toast.show(WELCOME);
      toast.update(DT);
      surface.update(DT);
      layer.update(DT);
    },
  };
}

test("a moving full screen of kit widgets stays within budget and keeps its atlas clean", async (t) => {
  const ui = screen();
  const visited = new Set<string>();
  for (let i = 0; i < 2_000; i++) {
    ui.frame();
    const id = ui.surface.focus.current?.id;
    if (id) visited.add(id);
  }
  const cells = Array.from({ length: 12 }, (_, i) => `tile:${i}`);
  assert.deepEqual(visited, new Set(cells), "the remote traverses the whole grid");
  const draws = ui.layer.atlas.draws;
  for (const page of ui.layer.atlas.pages) page.uploaded();
  const ms = await measureBudget(t, () => {
    const times: number[] = [];
    const references: number[] = [];
    for (let s = 0; s < SAMPLES; s++) {
      const meter = new CpuMeter();
      for (let lap = 0; lap < 4; lap++) {
        for (let i = 0; i < FRAMES / 4; i++) ui.frame();
        meter.lap();
      }
      times.push(meter.ms / FRAMES);
      references.push(...meter.references);
    }
    const value = median(times);
    t.diagnostic(`UI kit frame median: ${value.toFixed(4)} M5 Pro CPU ms`);
    return { value, references, samples: [times] };
  });
  assert.equal(ui.layer.atlas.draws, draws, "animation leaves the painted atlas unchanged");
  for (const page of ui.layer.atlas.pages) {
    assert.equal(page.full, false);
    assert.equal(page.dirtyCount, 0);
  }
  if (ms === undefined) return;
  // Provisional baseline: median 0.0441 ms across three attempts on a contended host.
  assert.ok(ms < 0.071, `${ms.toFixed(4)} M5 Pro CPU ms a frame; budget 0.071`);
});
