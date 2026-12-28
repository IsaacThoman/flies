import assert from "node:assert/strict";
import { test } from "node:test";
import * as THREE from "three";
import { FLY_LENGTH, FlyBody, createIntent } from "@fly/body";
import { EAT_RATE, GRAIN_COUNT, Pantry, World, grainHeightAt } from "@fly/world";
import type { Solid } from "@fly/world";
import { FlyView } from "../src/fly-view.ts";

const table = (solids: Solid[] = []) => new World({
  floor: { kind: "circle", r: 50 }, solids, patches: [], start: { x: 0, z: 0, yaw: 0 }, ceiling: 320,
});
const still = { air: { x: 0, y: 0, z: 0 }, meal: null };

function countQueries(world: World) {
  const surface = world.surface.bind(world);
  let calls = 0;
  world.surface = (...args) => {
    calls++;
    return surface(...args);
  };
  return () => calls;
}

test("a standing foot tracks its crystal through bites and removal without polling the terrain", () => {
  const world = table(), pantry = new Pantry(world);
  const body = new FlyBody(world, { x: 4, z: -3, yaw: Math.PI / 2 });
  const view = new FlyView(new THREE.Group(), world, false);
  const intent = createIntent();
  const update = () => view.update(body, intent, false, 0, 1 / 60, 1, false, undefined, undefined, pantry);
  const { feet } = view.model.rig.gait;
  const x = body.position.x + feet[2] * FLY_LENGTH, z = body.position.z - feet[0] * FLY_LENGTH;
  const sugar = pantry.drop("sugar", x, z), far = pantry.drop("sugar", -20, 10);
  const height = grainHeightAt(pantry, x, z, 0) / FLY_LENGTH;
  const queries = countQueries(world);
  update();
  const offsets = view.pose.footHeight!;
  assert.ok(height > 0.04 && Math.abs(offsets[0] - height) < 1e-6);
  assert.equal(offsets[1], 0);
  const initial = queries();
  assert.equal(initial, 7, "six surfaces and the crystal's support");
  pantry.eat(far, 1, 0.1);
  for (let i = 0; i < 90; i++) update();
  assert.equal(queries(), initial, "no work for a distant bite or quiet rest");
  const version = sugar.pile!.version;
  pantry.eat(sugar, 1, 1 / GRAIN_COUNT / EAT_RATE, x, z);
  assert.ok(sugar.pile!.version > version && pantry.foods.includes(sugar));
  update();
  assert.equal(view.pose.footHeight, offsets);
  assert.ok(offsets[0] > 0 && offsets[0] < height, "a second grain overlaps the centre");
  assert.equal(queries(), initial + 1, "only the crystal's support is checked again");
  pantry.eat(sugar, 1, 1 / GRAIN_COUNT / EAT_RATE, x, z);
  update();
  assert.equal(offsets[0], 0, "the grains under the claw were eaten before the rest of the pile");
  const replacement = pantry.drop("laced", x, z);
  update();
  assert.ok(offsets[0] > 0);
  pantry.remove(replacement);
  update();
  assert.equal(offsets[0], 0);
  view.model.dispose();
});

test("the support plane follows the posed fly on a curve, in flight and across a ledge", () => {
  const world = table([
    { name: "berry", footprint: { kind: "circle", x: 0, z: 0, r: 8 }, top: { kind: "dome", base: 1, height: 4, power: 1 } },
    { name: "rim", footprint: { kind: "circle", x: 20, z: 0, r: 1 }, top: { kind: "flat", y: 4 } },
    { name: "low step", footprint: { kind: "circle", x: 0, z: 49, r: 1 }, top: { kind: "flat", y: 0.2 } },
  ]);
  const body = new FlyBody(world, world.place.start), intent = createIntent();
  const view = new FlyView(new THREE.Group(), world, false);
  const update = () => view.update(body, intent, false, 0, 1 / 60);
  body.place(3, 1, 0.8);
  update();
  const offsets = view.pose.footHeight!, feet = view.model.rig.gait.feet;
  for (let leg = 0; leg < 6; leg++) {
    const point = view.model.object.localToWorld(new THREE.Vector3(feet[3 * leg], 0, feet[3 * leg + 2]));
    const expected = (world.heightAt(point.x, point.z) - point.y) * body.up.y / FLY_LENGTH;
    assert.ok(expected < 0 && Math.abs(offsets[leg] - expected) < 1e-6);
  }
  body.mode = "airborne";
  update();
  assert.ok(Array.from(offsets).every(h => h === 0));
  body.step(intent, still, 1 / 60);
  update();
  assert.ok(body.events.landed && offsets[0] < 0);
  body.place(20, 0, 0);
  update();
  assert.ok(Array.from(offsets).every(h => h === 0), "the claws do not reach for the floor below the rim");
  body.place(0, 49, 0);
  update();
  assert.equal(offsets[0], 0, "the front claw hangs beyond the table");
  assert.ok(offsets[2] < 0, "the middle claw can reach the table beside the step");
  view.model.dispose();
});

test("walking samples each planted stance once, including a swing completed between frames", () => {
  const world = table(), body = new FlyBody(world, world.place.start);
  const view = new FlyView(new THREE.Group(), world, false), intent = createIntent();
  const gait = view.model.rig.gait;
  view.update(body, intent, false, 0, 0);
  const queries = countQueries(world);
  const dt = 1 / 30;
  let plants = 0, between = 0;
  body.groundSpeed = 14 * FLY_LENGTH;
  body.mode = "walking";
  for (let i = 0; i < 30; i++) {
    const start = gait.time, swinging = gait.swinging.slice();
    body.position.z += body.groundSpeed * dt;
    view.update(body, intent, false, 0, dt);
    for (let leg = 0; leg < 6; leg++) {
      if (gait.lastLand[leg] <= start || gait.swinging[leg]) continue;
      plants++;
      if (!swinging[leg]) between++;
    }
    assert.equal(queries(), plants);
  }
  assert.ok(between > 0);
  view.model.dispose();
});

test("the wall pause reaches the view only on the ground", () => {
  const world = table(), body = new FlyBody(world, { x: 0, z: 48, yaw: 0 });
  const view = new FlyView(new THREE.Group(), world, false);
  const intent = { ...createIntent(), walking: true, speed: 10 };
  body.step(intent, still, 0.4);
  view.update(body, intent, false, 0, 1 / 60);
  assert.ok(body.probing > 0 && view.pose.probing === body.probing);
  body.mode = "airborne";
  view.update(body, intent, false, 0, 1 / 60);
  assert.equal(view.pose.probing, 0);
  view.model.dispose();
});
