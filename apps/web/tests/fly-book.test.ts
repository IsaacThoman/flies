import assert from "node:assert/strict";
import { test } from "node:test";
import { TV_FRAME } from "../src/display.ts";
import { FlyBook } from "../src/ui/fly-book.ts";
import type { FlyBookSnapshot } from "../src/ui/fly-book.ts";
import { kitRig } from "./shell-rig.ts";

test("the Fly Book exposes its selected page and distinguishes missing readings from zero", () => {
  const { kit } = kitRig();
  const book = new FlyBook(kit, null, { close() {}, rename() {}, follow() {}, rest() {}, add() {} });
  const snapshot: FlyBookSnapshot = {
    flies: [{ slot: 0, name: "Clover", born: Date.now(), mirrored: false, colour: "#ffd21f", followed: true }],
    home: "Picnic table", maxFlies: 3, today: null,
    needs: { hunger: 0.44, thirst: 0, fullness: 0.93, pressure: null, asleep: false, sleepStateSeconds: 85 },
    met: ["fruit"],
    readings: [{ smell: "fruit", kcs: 5, edges: { sweet: 8, fright: 0 }, sweet: 0, fright: null }],
    links: [],
  };
  const update = () => book.update(1 / 60, TV_FRAME, snapshot);
  book.open(0);
  update();
  assert.match(book.accessBody ?? "", /^Clover.*Home Picnic table/);
  const surface = book.accessSurface!;
  assert.equal(surface.access({ id: "fly-book-tab:needs", action: "activate" }), true);
  update();
  const reading = (name: string) => surface.describe().find((item) => item.name === name);
  assert.equal(surface.focus.current?.id, "fly-book-tab:needs");
  assert.equal(reading("Hunger")?.kind, "meter");
  assert.equal(reading("Hunger")?.value, 44);
  assert.equal(reading("Sleep pressure")?.kind, "text");
  assert.equal(reading("Sleep pressure")?.value, "Unavailable");
  assert.equal(surface.access({ id: "fly-book-tab:memories", action: "activate" }), true);
  update();
  assert.equal(reading("Hunger"), undefined);
  assert.equal(reading("Fruit, Sugar")?.kind, "meter");
  assert.equal(reading("Fruit, Sugar")?.value, 0);
  assert.equal(reading("Fruit, Fright")?.value, "Unavailable");
});
