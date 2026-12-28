// Ground marks and small deformations for the player's camera. The eyes
// share the actual crystal positions, but never the landing hop or marks.

import * as THREE from "three";
import { Spring, uiPreferences } from "@fly/ui";
import { BALL_RADIUS, FOODS, GRAIN_COUNT, MAX_DROPPED, SWOOP_DIVE, SWOOP_SECONDS, createGrains, swoopAt } from "@fly/world";
import type { Food, GrainPile, Pantry } from "@fly/world";
import { canvas2d, canvasTexture } from "../scene/build.ts";
import { DROP_HEIGHT } from "./hands.ts";
import type { Ball, Falling, Hands } from "./hands.ts";

const UP = new THREE.Vector3(0, 1, 0);
const RIPPLE = 0.52;
const BOUNCE = 0.18;
// A shadow per falling drop, a shadow and a ring per landing, and the ball.
const QUADS = 3 * MAX_DROPPED + 1;

let marks: THREE.Texture | null = null;

function markTexture() {
  const { canvas, g } = canvas2d(256, 128);
  const shade = g.createRadialGradient(64, 64, 0, 64, 64, 62);
  shade.addColorStop(0, "rgba(25, 25, 31, 0.78)");
  shade.addColorStop(0.48, "rgba(25, 25, 31, 0.47)");
  shade.addColorStop(1, "rgba(25, 25, 31, 0)");
  g.fillStyle = shade;
  g.fillRect(0, 0, 128, 128);
  // The two fine edges read on the pale picnic cloth and the dark lab bench.
  g.beginPath();
  g.arc(192, 64, 50, 0, 2 * Math.PI);
  g.lineWidth = 6;
  g.strokeStyle = "rgba(30, 29, 26, 0.56)";
  g.stroke();
  g.lineWidth = 3;
  g.strokeStyle = "#f7f4ec";
  g.stroke();
  return canvasTexture(canvas);
}

/** One draw for all the shadows and rings, including overlapping drops. */
export class ContactMarks {
  readonly mesh: THREE.Mesh<THREE.BufferGeometry, THREE.MeshBasicMaterial>;
  readonly tint = new THREE.Color(0xffffff);
  readonly #position = new THREE.BufferAttribute(new Float32Array(QUADS * 12), 3).setUsage(THREE.DynamicDrawUsage);
  readonly #color = new THREE.BufferAttribute(new Float32Array(QUADS * 16), 4).setUsage(THREE.DynamicDrawUsage);
  readonly #uv = new THREE.BufferAttribute(new Float32Array(QUADS * 8), 2).setUsage(THREE.DynamicDrawUsage);
  readonly #point = new THREE.Vector3();
  readonly #up = new THREE.Quaternion();
  readonly #lead = new THREE.Vector3();
  readonly #rings = Array.from({ length: MAX_DROPPED }, () => ({
    food: null as Food | null, r: 0, at: new THREE.Vector3(), up: new THREE.Quaternion(), age: RIPPLE,
  }));
  #next = 0;
  #live = 0;
  #count = 0;

  constructor() {
    const geometry = new THREE.BufferGeometry();
    geometry.setAttribute("position", this.#position);
    geometry.setAttribute("color", this.#color);
    geometry.setAttribute("uv", this.#uv);
    const indices: number[] = [];
    for (let i = 0; i < QUADS * 4; i += 4) indices.push(i, i + 2, i + 1, i + 2, i + 3, i + 1);
    geometry.setIndex(indices);
    this.mesh = new THREE.Mesh(geometry, new THREE.MeshBasicMaterial({
      map: marks ??= markTexture(), vertexColors: true, transparent: true, depthWrite: false,
      polygonOffset: true, polygonOffsetFactor: -3, polygonOffsetUnits: -3,
    }));
    this.mesh.name = "contact-marks";
    this.mesh.renderOrder = 2;
    this.mesh.frustumCulled = false;
    this.mesh.visible = false;
  }

  #stamp(x: number, y: number, z: number, up: THREE.Quaternion, radius: number, alpha: number, ring = false) {
    if (alpha <= 0 || this.#count >= QUADS) return;
    const base = this.#count++ * 4;
    for (let i = 0; i < 4; i++) {
      const u = i & 1, v = i >> 1;
      const p = this.#point.set(u ? radius : -radius, 0.025, v ? radius : -radius).applyQuaternion(up);
      this.#position.setXYZ(base + i, x + p.x, y + p.y, z + p.z);
      this.#uv.setXY(base + i, (ring ? 0.5 : 0) + u * 0.5, v);
      if (ring) this.#color.setXYZW(base + i, this.tint.r, this.tint.g, this.tint.b, alpha);
      else this.#color.setXYZW(base + i, 1, 1, 1, alpha);
    }
  }

  begin(hands: Hands, pantry: Pantry, dt: number, opacity: number) {
    this.#count = 0;
    if (opacity <= 0) {
      if (this.#live) {
        for (let i = 0; i < this.#rings.length; i++) this.#rings[i].age = RIPPLE;
        this.#live = 0;
      }
      return;
    }
    const kind = hands.events.landed;
    if (kind !== null) {
      const ring = this.#rings[this.#next];
      this.#next = (this.#next + 1) % this.#rings.length;
      const p = hands.landedAt;
      ring.at.copy(p);
      ring.up.setFromUnitVectors(UP, hands.landedNormal);
      ring.r = FOODS[kind].r;
      ring.age = 0;
      // Repeated drops can occupy exactly the same spot. Only the new one hops.
      const food = pantry.foods[pantry.foods.length - 1];
      ring.food = food?.kind === kind && food.x === p.x && food.z === p.z ? food : null;
      this.#live++;
    }
    if (!this.#live) return;
    this.#live = 0;
    for (let i = 0; i < this.#rings.length; i++) {
      const ring = this.#rings[i];
      if (ring.age >= RIPPLE) continue;
      const { at, up, r } = ring;
      const reduced = uiPreferences.reduceMotion;
      const k = Math.min(1, ring.age / (reduced ? 0.2 : RIPPLE));
      const size = reduced ? 1.12 : 1 + 0.96 * (1 - (1 - k) * (1 - k));
      this.#stamp(at.x, at.y, at.z, up, r * 1.35, 0.58 * (1 - k) ** 3 * opacity);
      this.#stamp(at.x, at.y, at.z, up, r * (64 / 50) * size, 0.5 * (1 - k) ** 2 * opacity, true);
      ring.age = k >= 1 ? RIPPLE : ring.age + dt;
      this.#live++;
    }
  }

  /** Phase of one short ballistic hop. Zero also leaves a falling or old patch unchanged. */
  bounce(food?: Food) {
    if (!food || !this.#live || uiPreferences.reduceMotion) return 0;
    for (let i = 0; i < this.#rings.length; i++) {
      const ring = this.#rings[i];
      if (ring.food === food && ring.age < BOUNCE) return ring.age / BOUNCE;
    }
    return 0;
  }

  fall(f: Falling, normal: THREE.Vector3Like, opacity: number) {
    const away = uiPreferences.reduceMotion ? 0 : Math.min(1, Math.max(0, (f.y - f.floor) / DROP_HEIGHT));
    this.#up.setFromUnitVectors(UP, normal);
    this.#stamp(f.x, f.floor, f.z, this.#up, FOODS[f.kind].r * (1.35 + 1.4 * away), (0.58 - 0.39 * away) * opacity);
  }

  /** A short head start on the dive, meeting the ball at the turn. */
  ball(ball: Ball, floorAt: (x: number, z: number, below: number) => number, opacity: number) {
    const t = ball.t;
    const lead = t < SWOOP_DIVE ? Math.min(SWOOP_DIVE, t + 0.085 / SWOOP_SECONDS) : t;
    const p = swoopAt(ball.from, ball.via, ball.to, lead, this.#lead);
    const floor = floorAt(p.x, p.z, p.y);
    const above = Math.max(0, p.y - floor - BALL_RADIUS);
    this.#stamp(p.x, floor, p.z, this.#up.identity(), BALL_RADIUS * (1.14 + above / 120), (1 - above / 220) * opacity);
  }

  end() {
    const count = this.#count;
    this.mesh.visible = count > 0;
    this.mesh.geometry.setDrawRange(0, count * 6);
    if (!count) return;
    this.#position.needsUpdate = this.#color.needsUpdate = this.#uv.needsUpdate = true;
  }
}

/** Each grain stays rigid. Smaller grains leave the surface a little higher and settle later. */
export function bouncingCrystals(still: THREE.InstancedMesh, material: THREE.MeshStandardMaterial, radius: number) {
  const geometry = still.geometry;
  const phase = new THREE.InstancedBufferAttribute(new Float32Array(still.instanceMatrix.count), 1).setUsage(THREE.DynamicDrawUsage);
  geometry.setAttribute("aBounce", phase);
  const moving = new THREE.InstancedMesh(geometry, material, still.instanceMatrix.count);
  // Only the player's material reads aBounce. Keeping the original material on
  // the eye layer preserves the silhouette through the whole landing.
  still.layers.disable(0);
  moving.instanceMatrix = still.instanceMatrix;
  const tint = new THREE.InstancedBufferAttribute(new Float32Array(still.instanceMatrix.count * 3), 3).setUsage(THREE.DynamicDrawUsage);
  moving.instanceColor = still.instanceColor = tint;
  moving.frustumCulled = moving.visible = false;
  moving.name = "bouncing-crystals";

  const falling = createGrains(radius);
  const matrix = new THREE.Matrix4();
  const scale = new THREE.Vector3();
  const slots = Array.from({ length: still.instanceMatrix.count / GRAIN_COUNT }, () => ({
    pile: undefined as GrainPile | undefined, version: -1, start: 0, end: 0, bounce: 0,
  }));
  let drops = 0, used = 0, previous = 0;
  function place(x: number, y: number, z: number, spin: number, bounce: number, pile?: GrainPile) {
    if (drops >= slots.length) return;
    const slot = slots[drops++];
    // Compact only the changed piles and those whose start moved. The hop
    // changes a separate attribute, leaving settled transforms untouched.
    const changed = !pile || slot.pile !== pile || slot.version !== pile.version || slot.start !== used;
    if (changed) {
      slot.pile = pile;
      slot.version = pile?.version ?? -1;
      slot.start = used;
      const grains = pile?.grains ?? falling;
      const c = pile ? 1 : Math.cos(spin), s = pile ? 0 : Math.sin(spin);
      for (let i = 0; i < grains.length; i++) {
        const g = grains[i];
        if (!g.amount) continue;
        matrix.makeRotationY(pile ? g.rotation : g.rotation + spin);
        matrix.scale(scale.set(g.radius, g.height, g.radius));
        matrix.setPosition(x + c * g.dx + s * g.dz, pile ? g.y : y, z + c * g.dz - s * g.dx);
        still.setMatrixAt(used, matrix);
        const shade = 0.85 + 0.15 * g.size / (0.22 * radius);
        tint.setXYZ(used++, shade, shade + 0.08 * g.wet, shade + 0.24 * g.wet);
      }
      slot.end = used;
      still.instanceMatrix.needsUpdate = tint.needsUpdate = true;
    } else used = slot.end;
    if (changed || slot.bounce !== bounce) {
      phase.array.fill(bounce, slot.start, slot.end);
      slot.bounce = bounce;
      phase.needsUpdate = true;
    }
  }

  function end() {
    still.count = moving.count = used;
    still.visible = moving.visible = used > 0;
    for (let i = drops; i < previous; i++) slots[i].pile = undefined;
    previous = drops;
    drops = used = 0;
  }
  return { moving, place, end };
}

export function crystalMaterial(still: THREE.MeshStandardMaterial) {
  const material = still.clone();
  material.onBeforeCompile = (shader) => {
    shader.vertexShader = shader.vertexShader
      .replace("#include <common>", "#include <common>\nattribute float aBounce;")
      .replace("#include <begin_vertex>", `#include <begin_vertex>
        float small = 1.0 - smoothstep(0.08, 0.20, length(instanceMatrix[0].xyz));
        float t = min(1.0, aBounce / (0.64 + 0.36 * small));
        transformed.y += (0.07 + 0.16 * small) * (4.0 * t * (1.0 - t)) / instanceMatrix[1].y;`);
  };
  material.customProgramCacheKey = () => "grain-hop";
  return material;
}

/** The last two millimetres flex against the stroke. The rigid eye mesh stays untouched. */
export class Barbs {
  readonly mesh: THREE.Mesh;
  readonly #bend = new Spring(0, 0.16, 0.71);
  readonly #spread = new Spring(0, 0.18, 0.7);
  readonly #position: THREE.BufferAttribute;
  readonly #rest: Float32Array;

  constructor(length: number, feather: THREE.Mesh) {
    const geometry = new THREE.PlaneGeometry(length * 0.38, length, 4, 18).translate(0, length / 2, 0);
    this.#position = geometry.getAttribute("position") as THREE.BufferAttribute;
    this.#position.setUsage(THREE.DynamicDrawUsage);
    this.#rest = new Float32Array(this.#position.array);
    this.mesh = new THREE.Mesh(geometry, feather.material);
    this.mesh.name = "feather-barbs";
    this.mesh.renderOrder = feather.renderOrder;
    this.mesh.visible = false;
    feather.layers.disable(0);
  }

  flex(pressure: number, stroke: number, dt: number) {
    this.#bend.to(pressure * (0.22 + stroke * 0.36));
    this.#spread.to(pressure);
    if (this.#bend.settled && this.#spread.settled) return;
    this.#bend.step(dt);
    this.#spread.step(dt);
    const p = this.#position, rest = this.#rest;
    for (let i = p.count - 1; i >= 0; i--) {
      const x = rest[i * 3], y = rest[i * 3 + 1];
      if (y > 2) break;
      const taper = (1 - y / 2) ** 2;
      const spread = this.#spread.value * taper;
      p.setXYZ(i, x * (1 + spread * 0.42) + this.#bend.value * taper, y + spread * Math.abs(x) * 0.42, -spread * 0.14);
    }
    p.needsUpdate = true;
  }
}
