import assert from "node:assert/strict";
import { test } from "node:test";
import { landingExtension } from "../src/fly-view.ts";

test("landing pose anticipates nearby descending contact without extending on ascent", () => {
  assert.equal(landingExtension(5, 100), 0);
  assert.equal(landingExtension(40, -100), 0);
  assert.equal(landingExtension(-1, -100), 0);
  assert.equal(landingExtension(20, -100), 0);
  assert.ok(landingExtension(10, -100) > 0);
  assert.equal(landingExtension(2, -100), 1);
  assert.ok(landingExtension(10, -200) > landingExtension(10, -100));
});

test("approach animation reads body state without sensing another surface", async () => {
  const THREE = await import("three");
  const { FlyBody, createIntent } = await import("@fly/body");
  const { createPicnic } = await import("@fly/world");
  const { FlyView } = await import("../src/fly-view.ts");
  const world = createPicnic();
  const body = new FlyBody(world, { x: 0, z: 0, yaw: 0 });
  const view = new FlyView(new THREE.Group(), world, false);
  body.mode = "airborne";
  body.position.y = 10;
  body.velocity.y = -100;
  world.surface = () => { throw new Error("animation must not sense another surface"); };
  view.update(body, createIntent(), false, 0, 1 / 60);
  assert.ok(Math.abs((view.pose.landing ?? 0) - 0.5) < 1e-9);
  view.model.dispose();
});

test("the pose projects relative air and local pressure and reuses no stale cues", async () => {
  const { FlyBody, createIntent } = await import("@fly/body");
  const { createPicnic } = await import("@fly/world");
  const { RESTING_SENSES } = await import("@fly/brain");
  const { RESTING_POSE } = await import("@fly/contracts");
  const { poseOf } = await import("../src/fly-view.ts");
  const body = new FlyBody(createPicnic(), { x: 0, z: 0, yaw: Math.PI / 2 });
  const intent = createIntent(), p = { ...RESTING_POSE };
  const sensed = {
    ...RESTING_SENSES, touchEyeLeft: 0.9, touchFrontRight: 0.2, touchNotum: 0.3, touchWings: 1, touchAbdomen: 0.4,
    bitter: 0.8, odor: { left: [0.3, 0.6, 0.1], right: [0.2, 0.1] },
  };
  const air = { x: 500, y: 0, z: 1400 };
  body.velocity.x = 0.1;
  poseOf(body, intent, false, 0, 1, false, p, sensed, air);
  assert.ok(Math.abs(p.windAhead! - 0.4999) < 1e-6);
  assert.equal(p.windLeft, -1);
  assert.equal(p.touchHeadYaw, 0.7);
  assert.equal(p.touchHeadPitch, 0.9);
  assert.equal(p.touchBack, 0.65);
  assert.equal(p.touchRear, 0.4);
  assert.equal(p.bitter, 0.8);
  assert.equal(p.odorLeft, 0.6);
  assert.equal(p.odorRight, 0.2);
  body.mode = "airborne";
  body.velocity.x = 180;
  body.velocity.z = 240;
  poseOf(body, intent, false, 0, 1, false, p, sensed, air);
  assert.equal(p.flightSpeed, 300);
  assert.equal(p.speed, 0);
  for (const v of [p.windAhead, p.windLeft, p.touchHeadPitch, p.touchHeadYaw, p.touchBack, p.touchRear]) assert.equal(v, 0);
  body.mode = "standing";
  poseOf(body, intent, false, 0, 1, false, p);
  for (const v of [p.bitter, p.odorLeft, p.odorRight, p.flightSpeed]) assert.equal(v, 0);
});
