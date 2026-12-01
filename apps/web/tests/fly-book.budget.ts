import assert from "node:assert/strict";
import { test } from "node:test";
import { Kit, UiLayer } from "@fly/ui";
import { measureUi } from "./ui-budget.ts";
import { TV_FRAME } from "../src/display.ts";
import { FlyBook } from "../src/ui/fly-book.ts";
import type { FlyBookSnapshot } from "../src/ui/fly-book.ts";
import { NameCard } from "../src/ui/shell/name-card.ts";
import { blankCanvas } from "./canvas.ts";

const DT = 1 / 60;
const FRAMES = 8_000;

test("the TV fly book keeps its portrait on the atlas within the UI frame budget", async (t) => {
  const make = (width: number, height: number) => ({ width, height, getContext: blankCanvas });
  const layer = new UiLayer(make);
  layer.resize(854, 480, 1280, 720);
  layer.legacy.visible = false;
  const kit = new Kit(layer, make);
  new NameCard(kit, null);
  const book = new FlyBook(kit, null, { close() {}, rename() {}, follow() {}, rest() {}, add() {} });
  // Keep the profile's age from rolling over during the harness's idle wait.
  const now = Date.now;
  const opened = now();
  Date.now = () => opened;
  t.after(() => { Date.now = now; });
  const snapshot: FlyBookSnapshot = {
    flies: [{ slot: 0, name: "Clover", born: opened - 3 * 86400_000, mirrored: false, colour: "#ffd21f", followed: true }],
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
  for (let i = 120; i < FRAMES * 4; i++) frame();
  const ms = await measureUi(t, frame, FRAMES, "Fly book profile and portrait").finally(() => {
    assert.equal(layer.atlas.draws, draws, "an open profile performs no atlas repaints");
  });
  if (ms === undefined) return;
  // Leave headroom above the initial hosted high of 0.01590 ms.
  assert.ok(ms < 0.020, `${ms.toFixed(4)} M5 Pro CPU ms a frame; budget 0.020`);
});
