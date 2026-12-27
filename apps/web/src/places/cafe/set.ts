import * as THREE from "three";
import { CAFE_GLASS, VentilationClock } from "@fly/world";
import type { Vec3 } from "@fly/world";
import { freeze, random } from "../../scene/build.ts";
import type { Felt, SceneSet } from "../types.ts";
import { GRAIN, GRAIN_VERTEX, TUMBLER, WARE, WARE_VERTEX } from "./finishes.ts";
import { illuminate, lighting, VERTEX } from "./light.ts";
import { MARBLE } from "./marble.ts";
import { crockery, dish, sugar, table } from "./ware.ts";

export function buildSet(): SceneSet {
  const group = new THREE.Group();
  const u = lighting();
  const marble = new THREE.Mesh(table(), new THREE.ShaderMaterial({ uniforms: u, vertexShader: VERTEX, fragmentShader: MARBLE }));
  const china = new THREE.Mesh(crockery(), new THREE.ShaderMaterial({ uniforms: u, vertexShader: WARE_VERTEX, fragmentShader: WARE }));
  const crystals = sugar(new THREE.ShaderMaterial({ uniforms: u, vertexShader: GRAIN_VERTEX, fragmentShader: GRAIN, transparent: true }));
  const tumbler = new THREE.Mesh(dish(CAFE_GLASS, 56), new THREE.ShaderMaterial({
    uniforms: u, vertexShader: VERTEX, fragmentShader: TUMBLER, transparent: true, depthWrite: false,
  }));
  tumbler.renderOrder = 3;
  group.add(marble, china, crystals, tumbler);
  group.traverse(freeze);

  let ripple = 0;
  const next = random(71).next;
  const vent = new VentilationClock(next);
  let draft = 0;
  let phase = 0;
  function feel(_dt: number, at: Readonly<Vec3>, felt: Felt) {
    if (draft < 0.01) return;
    // Air from high on the room side drifts toward the window. All flies
    // sample the same field, including during the slow spin-down.
    const spread = (at.x - 95) / 320;
    const speed = draft * (1 + at.y * 0.0011) / (1 + spread * spread);
    felt.air.x -= speed * 0.34;
    felt.air.y -= speed * 0.27;
    felt.air.z -= speed;
  }
  return {
    group,
    materials: [],
    // The sweep is in the very same marble the fly sees. The fine sugar
    // grains are below a facet's resolution.
    seen: [marble, china, tumbler],
    update(time, light, weather) {
      illuminate(u, time, light, weather);
    },
    ripple(x, z, strength) {
      u.uRipples.value[ripple].set(x, z, u.uTime.value, strength);
      ripple = 1 - ripple;
    },
    patchLift: (food) => food.pool ? 0 : Math.min(0.38, food.r * 0.45) * Math.min(1, 2 * food.amount),
    live(dt, around) {
      const food = around.pantry.foods;
      const portions = u.uFood.value;
      for (let i = 0; i < portions.length; i++) portions[i] = food[i]?.amount ?? 1;
      phase += dt;
      if (vent.tick(dt, around.quiet && !around.shared)) vent.start(next);
      const speed = vent.left > 0 ? 58 + 9 * Math.sin(phase * 1.2) : 0;
      draft += (speed - draft) * Math.min(1, dt / 7);
      feel(dt, around.fly, around.felt);
    },
    feel,
    happen(kind, random) {
      if (kind === "ventilation") vent.start(random);
    },
  };
}
