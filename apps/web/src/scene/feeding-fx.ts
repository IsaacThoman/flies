// Animation for the followed fly only. The pantry has already taken the
// bite. Even the pool's own ripple shader is shared with the eye cameras,
// so the faster rings at the mouth have their own player-only draw.

import * as THREE from "three";
import { GRAIN_SLOP, MOUTH_AHEAD, MOUTH_UP, STEP_UP } from "@fly/body";
import { LABELLAR_HZ } from "@fly/fly";
import { uiPreferences } from "@fly/ui";
import { createGrainPoint, createSurface, isDropped, nearestGrain } from "@fly/world";
import type { Food } from "@fly/world";
import type { FlyView } from "../fly-view.ts";
import type { Life } from "../life.ts";
import type { SceneSet } from "../places/types.ts";
import { BANANA_TILT, dropScale, dropShape, dropSpin } from "../tools/drop-shape.ts";
import { disposeAll, random } from "./build.ts";
import { DROPPED, WATER, acceptsPrints, inkOf } from "./prints.ts";
import type { Prints } from "./prints.ts";

const RINGS = 6;
const RING_LIFE = 0.84;
const CLEAR = new THREE.Color(0xe5f6ff);
const BUBBLE_LIFE = 0.35 + 1.2 + 0.3;

const VERTEX = /* glsl */ `
attribute vec4 aPulse;
attribute vec3 aNormal;
uniform float uTime, uRadius, uTilt;
uniform vec4 uCap;
varying float vEdge, vLight, vAlpha;
void main() {
  float age = (uTime - aPulse.w) / ${RING_LIFE};
  if (age >= 1.0) {
    gl_Position = vec4(2.0, 2.0, 2.0, 1.0);
    return;
  }
  // Only the narrow strip around the moving crest costs any pixels.
  vec2 dir = normalize(position.xy);
  vEdge = length(position.xy) * 2.0 - 3.0;
  float r = 0.1 + age * 1.05 + vEdge * 0.07;
  vLight = 0.55 + 0.45 * dir.y;
  vAlpha = smoothstep(0.0, 0.07, age) * (1.0 - smoothstep(0.12, 1.0, age));
  vec3 p = aPulse.xyz;
  if (uCap.x > 0.0) {
    // In the drop's frame, follow its shrinking shoulder. The two pieces
    // of fruit use their smooth envelopes beneath the uneven skin.
    p.xz += vec2(dir.x, -dir.y) * r;
    vec2 q = p.xz / (uRadius * uCap.xz);
    float d = dot(q, q);
    p.y = uRadius * (uCap.w + uCap.y * sqrt(max(0.0, 1.0 - d))) + uTilt * p.x + 0.012;
    vAlpha *= 1.0 - smoothstep(0.7, 0.98, d);
  } else {
    vec3 across = normalize(cross(aNormal, vec3(0.0, 0.0, 1.0)));
    p += (dir.x * across + dir.y * cross(aNormal, across)) * r;
    vAlpha *= 1.0 - smoothstep(0.91, 1.0, length(p.xz) / uRadius);
  }
  gl_Position = projectionMatrix * modelViewMatrix * vec4(p, 1.0);
}`;

const FRAGMENT = /* glsl */ `
varying float vEdge, vLight, vAlpha;
void main() {
  // The trough still reads on water where the crest catches white sky.
  float w = min(0.4, fwidth(vEdge) * 0.4);
  float light = (1.0 - smoothstep(0.05, 0.38 + w, abs(vEdge - 0.24))) * 0.35 * vLight;
  float dark = (1.0 - smoothstep(0.06, 0.44 + w, abs(vEdge + 0.38))) * 0.16;
  gl_FragColor = vec4(mix(vec3(0.06, 0.04, 0.03), vec3(1.0, 0.98, 0.9), light / (light + dark + 0.001)), (light + dark) * vAlpha);
}`;

export class FeedingFx {
  readonly droplet = new THREE.Mesh(new THREE.SphereGeometry(1, 14, 10), new THREE.MeshStandardMaterial({
    color: CLEAR, transparent: true, opacity: 0.42, roughness: 0.07, envMapIntensity: 1.8, depthWrite: false,
  }));
  readonly ripples: THREE.Mesh<THREE.InstancedBufferGeometry, THREE.ShaderMaterial>;
  readonly #prints: Prints;
  readonly #mouth = new THREE.Vector3();
  readonly #grain = createGrainPoint();
  readonly #surface = createSurface();
  readonly #rnd = random(137);
  readonly #pulse = new THREE.InstancedBufferAttribute(new Float32Array(RINGS * 4), 4).setUsage(THREE.DynamicDrawUsage);
  readonly #normal = new THREE.InstancedBufferAttribute(new Float32Array(RINGS * 3), 3).setUsage(THREE.DynamicDrawUsage);
  readonly #uniforms = { uTime: { value: 0 }, uRadius: { value: 1 }, uCap: { value: new THREE.Vector4() }, uTilt: { value: 0 } };
  #nextSpot = 0;
  #nextRing = 0;
  #pump = -1;
  #until = 0;
  #liquid: Food | null = null;
  #tint = WATER.tint;
  #bubbleAt = Infinity;
  #started = -Infinity;

  constructor(parent: THREE.Object3D, prints: Prints) {
    this.#prints = prints;
    // A sun reflection alone can fall between pixels on a drop this small.
    this.droplet.material.onBeforeCompile = shader => {
      shader.fragmentShader = shader.fragmentShader.replace("#include <opaque_fragment>", /* glsl */ `
        float rim = 1.0 - clamp(dot(normalize(vViewPosition), normal), 0.0, 1.0);
        float glint = 1.0 - smoothstep(0.04, 0.2, length((normal.xy - vec2(-0.36, 0.51)) * vec2(0.8, 1.2)));
        outgoingLight += vec3(0.9, 0.96, 1.0) * (glint + 0.4 * rim * rim);
        diffuseColor.a = min(1.0, diffuseColor.a + glint + 0.45 * rim);
        #include <opaque_fragment>`);
    };
    const strip = new THREE.RingGeometry(1, 2, 40);
    const g = new THREE.InstancedBufferGeometry();
    g.setIndex(strip.index);
    g.setAttribute("position", strip.attributes.position);
    g.setAttribute("aPulse", this.#pulse);
    g.setAttribute("aNormal", this.#normal);
    g.instanceCount = 0;
    this.ripples = new THREE.Mesh(g, new THREE.ShaderMaterial({
      uniforms: this.#uniforms, vertexShader: VERTEX, fragmentShader: FRAGMENT,
      transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -1, polygonOffsetUnits: -1,
    }));
    this.ripples.frustumCulled = false;
    this.ripples.matrixAutoUpdate = this.droplet.matrixAutoUpdate = false;
    this.ripples.renderOrder = 3;
    this.droplet.renderOrder = 4;
    this.ripples.visible = this.droplet.visible = false;
    parent.add(this.ripples, this.droplet);
  }

  update(fly: FlyView, life: Life, time: number, patchLift?: SceneSet["patchLift"]) {
    const food = life.eating ? life.senses.tasting.food : null;
    const reduced = uiPreferences.reduceMotion;
    if (food) {
      const ink = inkOf(food);
      this.#tint = ink?.tint ?? WATER.tint;
      if (food.pile) {
        if (time >= this.#nextSpot) this.#wet(life, food, time);
      } else if (!reduced && (ink || food.pool) && food.amount > 0) {
        const pump = Math.floor(fly.model.rig.time * LABELLAR_HZ);
        if (pump !== this.#pump || this.#liquid !== food) {
          this.#pump = pump;
          this.#ring(fly, life, food, time, patchLift);
        }
      }
    }
    const liquid = this.#liquid;
    if (liquid) {
      if (reduced || time >= this.#until || liquid.amount <= 0 || !life.pantry.foods.includes(liquid)) this.#stopRings();
      else {
        this.#uniforms.uTime.value = time;
        this.#uniforms.uRadius.value = liquid.r * (liquid.kind === "patch" ? 1 : dropScale(liquid.amount));
      }
    }
    this.#bubble(fly, life, time, reduced);
  }

  #wet(life: Life, food: Food, time: number) {
    // Use the very point the pantry ate from. The animated pads lag it
    // during extension, and the last bite may have removed that grain.
    const p = life.body.point(MOUTH_AHEAD, MOUTH_UP, 0, this.#mouth);
    const g = this.#grain;
    if (!nearestGrain(food, p.x, p.z, g) || (p.x - g.x) ** 2 + (p.z - g.z) ** 2 > (g.radius + GRAIN_SLOP) ** 2) return;
    this.#nextSpot = time + 0.4;
    const s = life.world.surface(g.x, g.z, this.#surface, g.y);
    if (!s.onTable || !acceptsPrints(life.world, s.solid)) return;
    this.#prints.addSpot(g.x, g.y, g.z, s.normal.x, s.normal.z, g.radius * 1.45, 0.24, food.kind === "laced" ? DROPPED.coffee! : WATER, time, 8);
  }

  #ring(fly: FlyView, life: Life, food: Food, time: number, patchLift?: SceneSet["patchLift"]) {
    const mesh = this.ripples;
    const cap = this.#uniforms.uCap.value;
    if (this.#liquid !== food) {
      this.#stopRings();
      this.#liquid = food;
      mesh.position.copy(food);
      mesh.rotation.y = isDropped(food) ? dropSpin(food.id) : 0;
      mesh.updateMatrix();
      const shape = isDropped(food) && dropShape(food.kind);
      if (shape) cap.set(shape.x, shape.y, shape.z, shape.lift);
      else if (food.kind === "found") cap.set(1.15 / food.r, 0.42 / food.r, 1.15 / food.r, 0);
      else cap.set(0, 0, 0, 0);
      this.#uniforms.uTilt.value = food.kind === "banana" ? BANANA_TILT : 0;
    }
    const p = fly.model.anchor("mouth", this.#mouth);
    const i = this.#nextRing;
    if (cap.x) {
      mesh.worldToLocal(p);
    } else {
      const s = life.world.surface(p.x, p.z, this.#surface, life.body.position.y + STEP_UP);
      const n = s.normal;
      p.y = s.y + (patchLift?.(food) ?? 0) + 0.012;
      p.sub(food);
      this.#normal.setXYZ(i, n.x, n.y, n.z);
    }
    this.#pulse.setXYZW(i, p.x, p.y, p.z, time);
    this.#pulse.needsUpdate = this.#normal.needsUpdate = true;
    this.#nextRing = (i + 1) % RINGS;
    if (mesh.geometry.instanceCount < RINGS) mesh.geometry.instanceCount++;
    this.#until = time + RING_LIFE;
    mesh.visible = true;
  }

  #stopRings() {
    this.#liquid = null;
    this.ripples.visible = false;
    this.ripples.geometry.instanceCount = this.#nextRing = 0;
  }

  #bubble(fly: FlyView, life: Life, time: number, reduced: boolean) {
    const drop = this.droplet, pose = fly.pose;
    if (reduced || life.hunger.fullness < 0.45) {
      this.#bubbleAt = Infinity;
      drop.visible = false;
      return;
    }
    if (this.#bubbleAt === Infinity) this.#bubbleAt = time + this.#rnd.range(8, 16);
    if (life.eating || life.activity !== "resting" || life.body.mode !== "standing" ||
        pose.airborne || pose.feed >= 0.05 || pose.crouch >= 0.05 || pose.groom || pose.sing || pose.sleep || pose.wings) {
      // Give the mouthparts time to fold back and the legs time to settle.
      this.#bubbleAt = Math.max(this.#bubbleAt, time + 0.5);
      drop.visible = false;
      return;
    }
    if (time >= this.#bubbleAt) {
      this.#started = time;
      this.#bubbleAt = time + this.#rnd.range(8, 16);
      drop.material.color.setHex(this.#tint).lerp(CLEAR, this.#tint === WATER.tint ? 0.88 : 0.18);
      drop.visible = true;
    }
    if (!drop.visible) return;
    const age = time - this.#started;
    if (age >= BUBBLE_LIFE) {
      drop.visible = false;
      return;
    }
    const r = 0.18 * THREE.MathUtils.smoothstep(age, 0, 0.35) * THREE.MathUtils.smoothstep(BUBBLE_LIFE - age, 0, 0.3);
    const p = fly.model.anchor("mouth", this.#mouth);
    drop.position.set(0, -0.72 * r, 0.65 * r).applyQuaternion(fly.root.quaternion).add(p);
    drop.scale.set(r, r * (1.04 + 0.025 * Math.sin(13 * age)), r);
    drop.updateMatrix();
  }

  clear() {
    this.#stopRings();
    this.#pump = -1;
    this.#nextSpot = 0;
    this.#bubbleAt = Infinity;
    this.#tint = WATER.tint;
    this.droplet.visible = false;
  }

  dispose() {
    this.clear();
    this.ripples.removeFromParent();
    this.droplet.removeFromParent();
    disposeAll(this.ripples);
    disposeAll(this.droplet);
  }
}
