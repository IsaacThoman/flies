// Footprints: what a foot carries after standing in what, how it runs out
// step by step, the ring they are drawn from, and a fly walking out of honey
// leaving a trail that is only drawn.

import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { test } from "node:test";
import { fileURLToPath } from "node:url";
import * as THREE from "three";
import { createFly } from "@fly/fly";
import { FOODS, FOUND_TASTES, PICNIC, Pantry, World, createSurface, topPeak } from "@fly/world";
import type { FoodKind } from "@fly/world";
import { availablePlaces } from "../src/instrument.ts";
import { sceneFor } from "../src/places/edition.ts";
import { DROPPED, EVERY, FAINTEST, Footprints, INKS, InkedFeet, KEEP, NO_PRINTS, PRINTS, Prints, STICKY_LIFE, WATER, WET_LIFE, inkOf } from "../src/scene/prints.ts";
import { walker } from "./walker.ts";

/** The foods that are dry, and leave nothing on a fly's feet. */
const DRY = new Set(["sugar", "spilt sugar", "biscuit crumb", "crumbs", "cake crumbs", "tart crumbs", "mints"]);
const HONEY = PICNIC.patches.find((p) => p.name === "honey")!;
const rgb = (tint: number) => [(tint >> 16) & 255, (tint >> 8) & 255, tint & 255];

test("every food in every place either leaves an ink or is dry, and water leaves wet prints", () => {
  const solids = new Set<string>();
  for (const edition of ["full", "rooms"] as const) {
    for (const id of availablePlaces(edition)) {
      const { place } = sceneFor(id, edition);
      for (const { name } of place.solids) solids.add(name);
      for (const { name } of place.patches) assert.ok(INKS[name] || DRY.has(name), `${edition}/${id}: what does ${name} leave?`);
    }
  }
  for (const name of NO_PRINTS) assert.ok(solids.has(name), `stale footprint exclusion: ${name}`);
  for (const name of Object.keys(FOUND_TASTES)) assert.ok(INKS[name] || DRY.has(name), name);
  for (const kind of Object.keys(FOODS) as FoodKind[]) assert.ok(kind in DROPPED);
  assert.equal(DROPPED.sugar, null);
  assert.equal(DROPPED.water, WATER);
  assert.ok(INKS["tomato juice"] && !INKS["tomato juice"].wet);
  assert.ok(INKS["fig flesh"] && !INKS["fig flesh"].wet);
  assert.ok(WATER.wet && !INKS.honey.wet && !DROPPED.berry!.wet);
  const [r, g, b] = rgb(INKS.honey.tint);
  assert.ok(r > g && g > b, "honey is amber");
  const [rr, rg, rb] = rgb(DROPPED.berry!.tint);
  assert.ok(rr > 2 * rg && rr > 2 * rb, "raspberry is red");
  const pantry = new Pantry(new World(PICNIC), PICNIC.patches);
  assert.equal(inkOf(pantry.drop("honey", 0, 0)), INKS.honey);
  assert.equal(inkOf(pantry.drop("sugar", 10, 0)), null);
  assert.equal(inkOf(pantry.foods.find((f) => f.name === "jam")!), INKS.jam);
});

test("a wet or sticky foot marks dry saucers, paper and upturned tumblers, leaving drink rims clear", () => {
  const model = createFly();
  const { feet, swinging } = model.rig.gait;
  const trail = new Footprints(new THREE.Group());
  for (const [edition, id, name, ink, prints] of [
    ["full", "picnic", "lemonade", INKS.lemonade, 0],
    ["full", "picnic", "saucer", INKS.lemonade, 1],
    ["full", "windowsill", "saucer", WATER, 1],
    ["full", "lab", "drop", WATER, 1],
    ["full", "restaurant", "tumbler", WATER, 0],
    ["full", "restaurant", "espresso cup", INKS.espresso, 0],
    ["rooms", "greenhouse", "water saucer", WATER, 0],
    ["rooms", "kitchen", "kitchen glass", INKS["orange juice"], 0],
    ["rooms", "restaurant", "juice glass", INKS["orange juice"], 0],
    ["rooms", "restaurant", "espresso cup", INKS.espresso, 0],
    ["rooms", "restaurant", "tumbler", null, 1],
  ] as const) {
    const { place } = sceneFor(id, edition);
    const world = new World(place);
    const pantry = new Pantry(world, place.patches);
    const label = `${edition}/${id}/${name}`;
    const solid = place.solids.findIndex(s => s.name === name);
    assert.ok(solid >= 0, label);
    const { footprint: f, top } = place.solids[solid];
    assert.equal(f.kind, "circle");
    // Aim a single foot at the right layer, even under leaves or a room ceiling.
    function plant(x: number, z: number) {
      model.object.position.set(x - feet[0], world.heightAt(x, z, topPeak(top)), z - feet[2]);
      swinging[0] = 1;
      trail.update(model, true, 0, world, pantry, 0);
      swinging[0] = 0;
      trail.update(model, true, 0, world, pantry, 0);
    }
    trail.clear();
    if (ink) {
      const source = pantry.foods.find(p => world.surface(p.x, p.z, createSurface(), p.y).solid === solid) ?? f;
      plant(source.x, source.z);
      assert.equal(trail.feet.ink[0], ink, label);
      assert.equal(trail.prints.count(0), 0, label);
    } else trail.feet.plant(0, true, INKS.honey, 0);
    const edge = top.kind === "dish" ? f.r * top.lip : name === "drop" ? f.r + 1 : f.r - 1;
    plant(f.x + edge, f.z);
    assert.equal(trail.feet.load[0], Math.fround(KEEP), label);
    assert.equal(trail.prints.count(0), prints, label);
  }
});

test("a foot loaded in food prints clearly at first, then fainter and fewer, about ten steps, and food loads it again", () => {
  const feet = new InkedFeet();
  assert.equal(feet.plant(0, false, null, 0), 0, "a clean foot leaves nothing");
  assert.equal(feet.plant(0, true, INKS.honey, 0), 0, "in the honey it prints nothing");
  assert.equal(feet.load[0], 1);
  // Every step it could print (the luckiest rolls) and every step it does on the unluckiest.
  const most: number[] = [];
  for (let s = 0; s < 30; s++) most.push(feet.plant(0, false, null, 0));
  feet.plant(0, true, INKS.honey, 0);
  const fewest: number[] = [];
  for (let s = 0; s < 30; s++) fewest.push(feet.plant(0, false, null, 0.999));
  const printed = most.filter((v) => v > 0);
  assert.ok(printed.length >= 9 && printed.length <= 13, `${printed.length} steps print`);
  assert.equal(printed[0], 1);
  for (let i = 1; i < printed.length; i++) assert.ok(Math.abs(printed[i] - printed[i - 1] * KEEP) < 1e-6, "each fainter than the last");
  assert.ok(printed.at(-1)! >= FAINTEST);
  assert.ok(most.slice(printed.length).every((v) => v === 0), "then none");
  // Below EVERY, only some steps print.
  assert.ok(fewest.every((v) => v === 0 || v >= EVERY));
  assert.ok(fewest.filter((v) => v > 0).length < printed.length);
  // Sugar is dry: it neither cleans the foot nor loads it.
  feet.plant(1, true, INKS.jam, 0);
  feet.plant(1, false, null, 0);
  const load = feet.load[1];
  assert.equal(feet.plant(1, true, null, 0), 0);
  assert.equal(feet.load[1], load);
  assert.equal(feet.ink[1], INKS.jam);
  // Stepping in water, it carries water.
  feet.plant(1, true, WATER, 0);
  assert.equal(feet.ink[1], WATER);
  assert.equal(feet.load[1], 1);
  feet.clear();
  assert.ok(feet.load.every((v) => v === 0) && feet.ink.every((v) => v === null));
});

test("rubbing cleans the active pair in about two seconds, even at different frame rates", () => {
  for (const hz of [30, 60]) {
    const feet = new InkedFeet();
    for (let leg = 0; leg < 6; leg++) feet.plant(leg, true, leg < 2 ? INKS.honey : INKS.espresso, 0);
    for (const first of [0, 4]) {
      for (let i = 0; i < 2 * hz; i++) {
        if (i === 1.5 * hz) assert.ok(feet.load[first] >= FAINTEST && feet.load[first] < EVERY);
        feet.clean(first === 0 ? 1 : 0, first === 4 ? 1 : 0, 1 / hz);
      }
      for (let leg = first; leg < first + 2; leg++) {
        assert.equal(feet.load[leg], 0);
        assert.equal(feet.ink[leg], null);
        assert.equal(feet.plant(leg, false, null, 0), 0, "even the luckiest step leaves nothing");
      }
      if (first === 0) {
        assert.ok(feet.load[2] > FAINTEST && feet.load[2] < 1);
        assert.equal(feet.load[4], 1);
        assert.equal(feet.load[5], 1);
      }
    }
  }
});

test("only the posed cleaning strokes on the ground clean the feet before the next walk", () => {
  const world = new World(PICNIC), pantry = new Pantry(world);
  const trail = new Footprints(new THREE.Group());
  const fly = walker(world, 0, 0, 0);
  const { feet } = trail;
  const run = (seconds: number, standing = true) => {
    for (let i = 0; i < seconds * 60; i++) {
      fly.step(1 / 60);
      trail.update(fly.model, standing, 1 / 60, world, pantry, fly.model.rig.time);
    }
  };
  for (let leg = 0; leg < 6; leg++) feet.plant(leg, true, INKS.jam, 0);
  fly.pose.groom = 1;
  run(0.5, false);
  assert.ok(feet.load.every(v => v === 1));
  run(2);
  assert.equal(feet.ink[0], null);
  assert.equal(feet.ink[5], INKS.jam);
  run(5);
  assert.ok(feet.ink.every(v => v === null));
  const before = trail.prints.count(fly.model.rig.time);
  fly.pose.groom = 0;
  fly.pose.speed = 2;
  run(2);
  assert.equal(trail.prints.count(fly.model.rig.time), before);
});

test("prints are a ring: the newest takes the oldest's place, they fade in time (water sooner), and none draws nothing", () => {
  const prints = new Prints(new THREE.Group());
  const geometry = prints.mesh.geometry as THREE.InstancedBufferGeometry;
  prints.update(0);
  assert.equal(prints.mesh.visible, false);
  assert.equal(prints.count(0), 0);
  for (let i = 0; i < PRINTS + 10; i++) prints.add(i, 0, 0, 0, 0, 0, 1, INKS.honey, 0);
  assert.equal(geometry.instanceCount, PRINTS);
  assert.equal(prints.count(0), PRINTS);
  const at = geometry.getAttribute("aAt").array;
  assert.equal(at[0], PRINTS, "the first slot holds a newer print");
  assert.equal(at[10 * 4], 10, "the eleventh is the oldest left");
  prints.add(0, 0, 0, 0, 0, 0, 1, WATER, 10);
  prints.update(10);
  assert.equal(prints.mesh.visible, true);
  assert.equal(prints.count(10 + WET_LIFE - 1), PRINTS);
  assert.equal(prints.count(10 + WET_LIFE + 1), PRINTS - 1, "the water dried first");
  prints.update(STICKY_LIFE + 1);
  assert.equal(prints.count(STICKY_LIFE + 1), 0);
  assert.equal(prints.mesh.visible, false, "nothing to draw once all are gone");
  prints.add(0, 0, 0, 0, 0, 0, 1, INKS.honey, 200);
  prints.clear();
  prints.update(200);
  assert.equal(prints.count(200), 0);
  assert.equal(geometry.instanceCount, 0);
  assert.equal(prints.mesh.visible, false);
});

test("pads, damp spots and glaze rings share a draw and dry on their own clocks", () => {
  const group = new THREE.Group();
  const prints = new Prints(group);
  prints.add(0, 0, 0, 0, 0, 0, 1, WATER, 10);
  prints.addSpot(1, 0, 2, 0, 0, 0.75, 0.25, WATER, 10, 12);
  prints.addRing(2, 0, 3, 0, 0, 1.5, 0.25, INKS.honey, 10, 60);
  prints.update(10);
  assert.equal(group.children.length, 1);
  const geometry = prints.mesh.geometry as THREE.InstancedBufferGeometry;
  assert.equal(geometry.instanceCount, 3);
  const lie = geometry.getAttribute("aLie"), ink = geometry.getAttribute("aInk");
  assert.ok(lie.getW(0) > 0 && lie.getW(1) < 0 && lie.getW(2) < 0);
  assert.equal(lie.getZ(1), 0.75);
  assert.equal(lie.getZ(2), 1.5);
  assert.equal(ink.getW(1), -12, "the wet edge retreats");
  assert.equal(ink.getW(2), 60, "the rim stays put");
  assert.equal(prints.count(21), 3);
  assert.equal(prints.count(22), 2);
  assert.equal(prints.count(10 + WET_LIFE), 1);
  prints.update(70);
  assert.equal(prints.count(70), 0);
  assert.equal(prints.mesh.visible, false);
  prints.addSpot(1, 0, 2, 0, 0, 1, 0.3, WATER, 80);
  prints.addRing(2, 0, 3, 0, 0, 1, 0.3, INKS.jam, 80);
  assert.equal(prints.count(80), 2);
  prints.clear();
  assert.equal(prints.count(80), 0);
  assert.equal(geometry.instanceCount, 0);
});

test("only finishing a liquid drop leaves its tint on a printable surface", () => {
  const world = new World(PICNIC);
  const pantry = new Pantry(world);
  const trail = new Footprints(new THREE.Group());
  const geometry = trail.prints.mesh.geometry;
  for (const kind of ["honey", "jam", "berry", "coffee", "water", "banana", "sugar", "laced"] as const) {
    trail.clear();
    const food = pantry.drop(kind, 1, 2);
    pantry.eat(food, 1, 1);
    trail.afterBite(food, world, pantry, 1);
    assert.equal(trail.prints.count(1), 0);
    pantry.eat(food, 1, 4);
    trail.afterBite(food, world, pantry, 5);
    assert.equal(pantry.foods.length, 0);
    if (kind === "sugar" || kind === "laced") {
      assert.equal(trail.prints.count(5), 0);
      continue;
    }
    assert.equal(trail.prints.count(5), 1);
    const ink = inkOf(food)!;
    assert.deepEqual([...geometry.attributes.aAt.array.slice(0, 4)], [1, 0, 2, 5]);
    assert.deepEqual([...geometry.attributes.aInk.array.slice(0, 3)], rgb(ink.tint).map(c => Math.fround(c / 255)));
    assert.equal(geometry.attributes.aLie.getZ(0), Math.fround(food.r));
    assert.equal(trail.prints.count(5 + (ink.wet ? WET_LIFE : STICKY_LIFE)), 0);
  }
  const dew = world.solids.find(s => s.name === "dew")!.footprint;
  const food = pantry.drop("honey", dew.x, dew.z);
  pantry.eat(food, 1, 4);
  trail.afterBite(food, world, pantry, 10);
  assert.equal(trail.prints.count(10), 0, "no glaze floating on a dewdrop");
});

test("a fly walking out of the honey leaves a trail of honey prints on the table where its feet were set down, and only drawn", () => {
  const world = new World(PICNIC);
  const pantry = new Pantry(world, PICNIC.patches);
  const foods = pantry.foods.map((f) => ({ ...f }));
  const footprints = new Footprints(new THREE.Group());
  const geometry = footprints.prints.mesh.geometry as THREE.InstancedBufferGeometry;
  // In the honey, heading out of it toward +z across the enamel.
  const fly = walker(world, HONEY.x, HONEY.z, 0);
  fly.pose.speed = 2;
  let time = 0;
  const run = (seconds: number, standing = true) => {
    for (let i = 0; i < seconds * 60; i++) {
      time += 1 / 60;
      fly.step(1 / 60);
      footprints.update(fly.model, standing, 1 / 60, world, pantry, time);
    }
  };
  run(0.5);
  assert.equal(geometry.instanceCount, 0, "nothing printed in the honey");
  assert.ok(footprints.feet.load.every((v) => v === 1), "every foot carries honey");
  run(4);
  const count = geometry.instanceCount;
  assert.ok(count >= 30 && count <= 80, `${count} prints`);
  assert.ok(footprints.feet.load.every((v) => v < FAINTEST), "its feet are clean");
  const at = geometry.getAttribute("aAt").array;
  const ink = geometry.getAttribute("aInk").array;
  const lie = geometry.getAttribute("aLie").array;
  const [r, g, b] = rgb(INKS.honey.tint).map((v) => v / 255);
  for (let i = 0; i < count; i++) {
    const x = at[i * 4], y = at[i * 4 + 1], z = at[i * 4 + 2];
    assert.ok(Math.hypot(x - HONEY.x, z - HONEY.z) > HONEY.r, "outside the honey");
    assert.ok(z > HONEY.z && Math.abs(x - HONEY.x) < 2, "along its way");
    assert.equal(y, 0, "on the table");
    assert.ok(lie[i * 4] === 0 && lie[i * 4 + 1] === 0, "lying flat on it");
    assert.ok(Math.abs(ink[i * 4] - r) < 1e-6 && Math.abs(ink[i * 4 + 1] - g) < 1e-6 && Math.abs(ink[i * 4 + 2] - b) < 1e-6 && ink[i * 4 + 3] === STICKY_LIFE);
  }
  // The trail runs out a short way from the honey.
  let far = 0;
  for (let i = 0; i < count; i++) far = Math.max(far, at[i * 4 + 2] - HONEY.z - HONEY.r);
  assert.ok(far > 3 && far < 25, `the trail goes ${far.toFixed(1)} mm`);
  run(2);
  assert.equal(geometry.instanceCount, count, "clean feet leave nothing");
  // The pantry is as it was: the fly can't taste its prints.
  assert.deepEqual(pantry.foods.map((f) => ({ ...f, amount: 1 })), foods.map((f) => ({ ...f, amount: 1 })));
  assert.equal(footprints.prints.count(time), count);
  footprints.clear();
  assert.equal(footprints.prints.count(time), 0);
});

test("feet set down in the air, or by a fly standing in water, print nothing; walking on from the water leaves wet prints", () => {
  const world = new World(PICNIC);
  const pantry = new Pantry(world, []);
  pantry.drop("water", 0, 0);
  const footprints = new Footprints(new THREE.Group());
  const geometry = footprints.prints.mesh.geometry as THREE.InstancedBufferGeometry;
  const fly = walker(world, 0, -0.5, 0);
  fly.pose.speed = 1.5;
  let time = 0;
  const run = (seconds: number, standing: boolean) => {
    for (let i = 0; i < seconds * 60; i++) {
      time += 1 / 60;
      fly.step(1 / 60);
      footprints.update(fly.model, standing, 1 / 60, world, pantry, time);
    }
  };
  run(3, false);
  assert.equal(geometry.instanceCount, 0);
  assert.ok(footprints.feet.load.every((v) => v === 0), "nothing taken up off the ground");
  const back = walker(world, 0, -0.5, 0);
  back.pose.speed = 1.5;
  for (let i = 0; i < 4 * 60; i++) {
    time += 1 / 60;
    back.step(1 / 60);
    footprints.update(back.model, true, 1 / 60, world, pantry, time);
  }
  assert.ok(geometry.instanceCount > 10);
  assert.ok(footprints.prints.count(time) > 10);
  assert.equal(footprints.prints.count(time + WET_LIFE), 0, "and they dry");
});

// As the nervous system's probe does: the footprints are looked at every frame
// on the TV's JavaScript, so they must allocate nothing, even setting prints down.
test("footprints and clinging specks allocate nothing but boxed numbers per frame, even without a JIT", () => {
  const probe = fileURLToPath(new URL("prints-probe.ts", import.meta.url));
  const result = spawnSync(process.execPath, ["--no-opt", "--no-maglev", "--no-sparkplug", probe], { encoding: "utf8" });
  assert.equal(result.status, 0, result.stderr);
  const { micros, prints, numberSize, sizes } = JSON.parse(result.stdout) as { micros: number; prints: number; numberSize: number; sizes: Record<string, string[]> };
  console.log(`  footprints: ${micros.toFixed(1)} µs a frame in V8's interpreter (no JIT), ${prints} prints set down while sampled`);
  assert.ok(prints > 0, "the sample includes prints being set down");
  const others = Object.entries(sizes).filter(([size]) => Number(size) !== numberSize);
  assert.deepEqual(others, [], `allocations other than ${numberSize}-byte numbers`);
});
