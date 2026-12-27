import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { test } from "node:test";
import { fileURLToPath } from "node:url";
import { FoodMirror, fromWire, toWire } from "@fly/net";
import { EAT_RATE, GRAIN_COUNT, Pantry, World, createGrainPoint, createSurface, grainHeightAt, nearestGrain, scatterGrains } from "../src/index.ts";
import type { Food, Solid } from "../src/index.ts";

function table(solids: Solid[] = []) {
  return new World({ floor: { kind: "rect", hx: 10, hz: 10 }, solids, patches: [], start: { x: 0, z: 0, yaw: 0 }, ceiling: 30 });
}

function checkAmount(food: Food, expected: number) {
  const grains = food.pile!.grains;
  assert.equal(grains.length, 20);
  assert.ok(grains.every(g => g.amount >= 0 && g.amount <= 1 && g.wet >= 0 && g.wet <= 1));
  assert.equal(food.amount, grains.reduce((sum, g) => sum + g.amount, 0) / grains.length);
  assert.ok(Math.abs(food.amount - expected) < 1e-12, `expected ${expected}, got ${food.amount}`);
}

for (const kind of ["sugar", "laced"] as const) test(`${kind} dissolves nearest the mouth, with only the overflow going to the next grain`, () => {
  const pantry = new Pantry(table());
  const food = pantry.drop(kind, 2, -1);
  const grains = food.pile!.grains;
  checkAmount(food, 1);
  assert.ok(grains.every(g => Math.hypot(g.dx, g.dz) + g.radius <= food.r + 1e-12));
  const point = createGrainPoint();
  const first = grains[15];
  const x = food.x + first.dx, z = food.z + first.dz;
  assert.equal(nearestGrain(food, x, z, point), first);
  assert.deepEqual(point, { index: 15, x, y: 0, z, radius: first.size });
  const order = [...grains].sort((a, b) => Math.hypot(a.dx - first.dx, a.dz - first.dz) - Math.hypot(b.dx - first.dx, b.dz - first.dz));
  const dt = 1 / GRAIN_COUNT / EAT_RATE;
  pantry.eat(food, 1, dt / 2, x, z);
  assert.ok(first.wet > 0 && first.radius < first.size && first.height < first.lift);
  assert.equal(first.amount, 0.5);
  assert.ok(order.slice(1).every(g => g.amount === 1 && !g.wet));
  checkAmount(food, 0.975);
  pantry.eat(food, 1, dt, x, z);
  assert.equal(first.amount, 0);
  assert.equal(nearestGrain(food, x, z, point), order[1]);
  assert.ok(Math.abs(order[1].amount - 0.5) < 1e-12);
  assert.ok(order.slice(2).every(g => g.amount === 1));
  checkAmount(food, 0.925);
  pantry.eat(food, 1, dt);
  checkAmount(food, 0.875);
  pantry.eat(food, 1, 10, x, z);
  checkAmount(food, 0);
  assert.equal(nearestGrain(food, x, z, point), null);
  assert.equal(pantry.foods.length, 0);
});

test("the room sends just the drop, including on a partial welcome and a refused final bite", () => {
  const world = table();
  const pantry = new Pantry(world);
  const mirror = new FoodMirror(world, pantry);
  const food = pantry.drop("laced", 0, 0);
  const wire = toWire(food);
  assert.equal(wire.length, 10);
  assert.deepEqual(fromWire(world, wire), food);
  wire[7] = 0.625;
  mirror.welcome([wire]);
  const mine = pantry.foods[0];
  checkAmount(mine, 0.625);
  const pile = mine.pile!;
  const last = pile.grains[GRAIN_COUNT - 1];
  const bite = pantry.eat(mine, 1, 0.02 / EAT_RATE, last.dx, last.dz);
  mirror.ate(mine, bite);
  mirror.sent(1);
  mirror.apply(0, [[mine.id, 0.45]], [], undefined);
  checkAmount(mine, 0.43);
  assert.equal(mine.pile, pile);
  assert.ok(last.amount < 1 && last.amount > 0, "the local bite remains visible");
  mirror.apply(1, [[mine.id, 0.45]], [], 0);
  checkAmount(mine, 0.45);
  mirror.ate(mine, pantry.eat(mine, 1, 5));
  mirror.sent(2);
  checkAmount(mine, 0);
  mirror.apply(2, [[mine.id, 0.0123]], [], 0, [0, 0]);
  checkAmount(mine, 0.0123);
  assert.equal(mine.pile, pile);
  assert.ok(nearestGrain(mine, 0, 0, createGrainPoint()));
});

test("a sliding grain carries its taste and foot height, leaving the original wire position alone", () => {
  const world = table();
  const pantry = new Pantry(world);
  const food = pantry.drop("sugar", 0, 0);
  const wire = toWire(food);
  const g = food.pile!.grains[0];
  const start = grainHeightAt(pantry, 0, -0.1, 0);
  assert.ok(start > 0);
  scatterGrains(pantry.foods, world, food, 1, 0, 0.1, 16);
  pantry.update(1 / 60);
  const speed = g.vx;
  assert.ok(g.dx > 0 && speed > 0);
  pantry.update(1 / 60);
  assert.ok(g.vx > 0 && g.vx < speed);
  pantry.update(1);
  assert.equal(g.vx, 0);
  assert.equal(food.pile!.moving, false);
  assert.ok(g.dx > food.r);
  assert.equal(pantry.touching(g.dx, 0, 0, 0), food);
  assert.equal(pantry.touching(0, 0, -0.1, 0), null);
  assert.equal(grainHeightAt(pantry, 0, -0.1, 0), 0);
  assert.ok(grainHeightAt(pantry, g.dx, 0, 0) > 0);
  assert.deepEqual(toWire(food), wire);
  pantry.eat(food, 1, 0.025 / EAT_RATE, g.dx, 0);
  assert.ok(grainHeightAt(pantry, g.dx, 0, 0) < start);
  pantry.eat(food, 1, 0.025 / EAT_RATE, g.dx, 0);
  assert.equal(grainHeightAt(pantry, g.dx, 0, 0), 0);
  assert.equal(pantry.touching(g.dx, 0, 0, 0), null);
});

test("the scatter stays on its own layer and tracks the slope to its edge", () => {
  const world = table([{ name: "ramp", footprint: { kind: "box", x: 0, z: 0, hx: 2, hz: 2, angle: 0 }, top: { kind: "ramp", low: 2, high: 5 }, bottom: 1.8 }]);
  const pantry = new Pantry(world);
  const top = pantry.drop("laced", 1, 0);
  const below = pantry.drop("sugar", 1, 0, 0);
  const bottom = structuredClone(below.pile);
  const surface = createSurface();
  for (let i = 0; i < 90; i++) {
    scatterGrains(pantry.foods, world, top, 1, 0, 4, 0.6);
    pantry.update(1 / 60);
    for (const grain of top.pile!.grains) {
      world.surface(top.x + grain.dx, top.z + grain.dz, surface);
      assert.equal(surface.solid, 0);
      assert.equal(surface.y, grain.y);
    }
  }
  assert.deepEqual(below.pile, bottom);
  const g = top.pile!.grains[0];
  assert.ok(g.dx > 0.9 && g.y > top.y);
  assert.ok(grainHeightAt(pantry, top.x + g.dx, top.z, g.y) > 0);
  assert.equal(grainHeightAt(pantry, top.x + g.dx, top.z, 0), 0);
});

test("a drop fits beside a rim, and a strong kick cannot cross a thin obstacle or leave the table", () => {
  const world = table([{ name: "pane", footprint: { kind: "box", x: 0.3, z: 0, hx: 0.01, hz: 2, angle: 0 }, top: { kind: "flat", y: 3 } }]);
  const pantry = new Pantry(world);
  const wall = pantry.drop("sugar", 0, 0);
  const edge = pantry.drop("sugar", 9.85, 0);
  for (const food of [wall, edge]) {
    scatterGrains(pantry.foods, world, food, 1, 0, 2, 13);
    pantry.update(0.12);
    for (const g of food.pile!.grains) {
      assert.ok(world.onTable(food.x + g.dx, food.z + g.dz));
      if (food === wall) assert.ok(g.dx < 0.29);
    }
  }
  assert.ok(wall.pile!.grains[0].dx === 0);
});

test("the grain hot paths allocate only boxed numbers without a JIT", () => {
  const probe = fileURLToPath(new URL("grains-probe.ts", import.meta.url));
  const result = spawnSync(process.execPath, ["--no-opt", "--no-maglev", "--no-sparkplug", probe], { encoding: "utf8" });
  assert.equal(result.status, 0, result.stderr);
  const { numberSize, sizes } = JSON.parse(result.stdout) as { numberSize: number; sizes: Record<string, string[]> };
  assert.ok(sizes[numberSize]?.includes("stepGrains"));
  assert.deepEqual(Object.entries(sizes).filter(([size]) => Number(size) !== numberSize), []);
});
