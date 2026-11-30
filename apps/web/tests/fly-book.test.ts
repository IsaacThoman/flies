import assert from "node:assert/strict";
import { test } from "node:test";
import { freshDay } from "../src/settings.ts";
import { TV_FRAME } from "../src/display.ts";
import { FlyBook } from "../src/ui/fly-book.ts";
import type { FlyBookSnapshot } from "../src/ui/fly-book.ts";
import { kitRig } from "./shell-rig.ts";

test("the Fly Book exposes its selected page and distinguishes missing readings from zero", () => {
  const { kit } = kitRig();
  const book = new FlyBook(kit, null, { close() {}, rename() {}, follow() {}, rest() {}, add() {} });
  const snapshot: FlyBookSnapshot = {
    flies: [{ slot: 0, name: "Clover", born: Date.now(), mirrored: false, colour: "#ffd21f", followed: true }],
    home: "Picnic table", maxFlies: 3, today: { ...freshDay("2026-11-30"), meals: 1, takeOffs: 1, groomed: 0.5 },
    needs: { hunger: 0.44, thirst: 0, fullness: 0.93, pressure: null, asleep: false, sleepStateSeconds: 85 },
    met: ["fruit"],
    mealSmells: ["fruit"],
    readings: [{ smell: "fruit", kcs: 5, edges: { sweet: 8, fright: 0 }, sweet: 0, fright: null }],
    links: [],
  };
  const update = () => book.update(1 / 60, TV_FRAME, snapshot);
  book.open(0, true);
  update();
  assert.match(book.accessBody ?? "", /^Clover.*Home Picnic table/);
  const surface = book.accessSurface!;
  assert.equal(surface.access({ id: "fly-book-tab:needs", action: "activate" }), true);
  update();
  const reading = (name: string) => surface.describe().find((item) => item.name === name);
  assert.equal(surface.focus.current?.id, "fly-book-tab:needs");
  assert.equal(surface.showingFocus, true);
  assert.equal(reading("Hunger")?.kind, "text");
  assert.equal(reading("Hunger")?.value, "Peckish");
  assert.equal(reading("Sleepiness")?.value, "Unavailable");
  assert.equal(surface.access({ id: "fly-book-tab:today", action: "activate" }), true);
  update();
  assert.match(book.accessBody ?? "", /Meal 1.*Take-off 1.*Grooming < 1 s/);
  assert.equal(surface.access({ id: "fly-book-tab:memories", action: "activate" }), true);
  update();
  assert.match(book.accessBody ?? "", /Smell-linked wiring changes\./);
  assert.match(book.accessBody ?? "", /Smelled during a meal: Fruit/);
  assert.equal(reading("Hunger"), undefined);
  assert.equal(reading("Fruit, Sugar")?.kind, "meter");
  assert.equal(reading("Fruit, Sugar")?.value, 0);
  assert.equal(reading("Fruit, Fright")?.value, "Unavailable");
});

test("at the TV limit, Add passes remote focus to the new portrait and Down reaches Follow", () => {
  const { kit, step } = kitRig();
  const fly = (slot: number) => ({ slot, name: ["Pip", "Dot", "Cocoa"][slot], born: 0, mirrored: false, colour: "#ffd21f", followed: slot === 0 });
  const snapshot: FlyBookSnapshot = {
    flies: [fly(0), fly(1)], home: "Picnic", maxFlies: 3,
    needs: null, today: null, met: [], readings: null, links: [],
  };
  const book = new FlyBook(kit, null, {
    close() {}, rename() {}, follow() {}, rest() {},
    add() { snapshot.adding = true; },
  });
  const update = () => book.update(1 / 60, TV_FRAME, snapshot);
  book.open(0, true);
  update();
  book.accessSurface!.access({ id: "fly-book-tab:companions", action: "activate" });
  update();
  book.press("up");
  assert.equal(book.focusId, "fly-book-add");
  book.press("select");
  book.press("select");
  step(update, 40);
  assert.equal(snapshot.adding, true);
  assert.notEqual(book.focusId, "fly-book-add");
  snapshot.adding = false;
  snapshot.flies = [...snapshot.flies, fly(2)];
  update();
  assert.equal(book.slot, 2);
  assert.equal(book.focusId, "fly-book-fly-2");
  assert.equal(book.accessSurface!.describe().some(({ id }) => id === "fly-book-add"), false);
  book.press("down");
  assert.equal(book.focusId, "fly-book-follow");
});
