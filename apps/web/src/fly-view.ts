// The fly as it is drawn: the model (packages/fly, through the FlyModel
// contract) placed where the body is, turned the way it faces and tilted to
// the surface under it, posed from what it is doing, with a soft shadow. It
// takes the shadow of anything passing over the place (scene/shade.ts).

import * as THREE from "three";
import { createFly } from "@fly/fly";
import type { FlyModelWithRig } from "@fly/fly";
import type { BrainSenses } from "@fly/brain";
import type { FlyPose } from "@fly/contracts";
import { RESTING_POSE } from "@fly/contracts";
import { FLY_LENGTH, WIND_FULL_SPEED } from "@fly/body";
import type { FlyBody, Intent } from "@fly/body";
import { MAX_DROPPED, createSurface, grainHeightAt } from "@fly/world";
import type { GrainPile, Pantry, Vec3, World } from "@fly/world";
import { canvas2d, canvasTexture } from "./scene/build.ts";
import { shaded } from "./scene/shade.ts";

function shadowTexture() {
  const { canvas, g } = canvas2d(64, 64);
  const grad = g.createRadialGradient(32, 32, 0, 32, 32, 32);
  grad.addColorStop(0, "rgba(20, 40, 70, 0.55)");
  grad.addColorStop(0.5, "rgba(20, 40, 70, 0.3)");
  grad.addColorStop(1, "rgba(20, 40, 70, 0)");
  g.fillStyle = grad;
  g.fillRect(0, 0, 64, 64);
  return canvasTexture(canvas);
}

export class FlyView {
  readonly model: FlyModelWithRig;
  readonly root = new THREE.Group();
  readonly pose: FlyPose = { ...RESTING_POSE };
  /** Its own shadow; none for another player's fly, whose shadows are drawn together (online/others.ts). */
  readonly shadow: THREE.Mesh | null;
  #up = new THREE.Vector3(0, 1, 0);
  #q = new THREE.Quaternion();
  #yaw = new THREE.Quaternion();
  #tilt = new THREE.Quaternion();
  #world: World;
  readonly #footHeight = new Float32Array(6);
  readonly #contacts = Array.from({ length: 6 }, () => new THREE.Vector3());
  readonly #surfaceY = new Float64Array(6);
  readonly #piles = Array.from({ length: MAX_DROPPED }, () => ({ pile: undefined as GrainPile | undefined, version: -1 }));
  #nearby = 0;
  #pantry?: Pantry;
  #grounded: FlyBody | null = null;
  #placement = -1;

  constructor(parent: THREE.Object3D, world: World, shadow = true) {
    this.#world = world;
    this.model = createFly();
    this.pose.footHeight = this.#footHeight;
    this.model.rig.gait.onPlant = (leg) => {
      if (this.#grounded) this.#plant(leg);
    };
    this.model.object.scale.setScalar(FLY_LENGTH);
    const materials = new Set<THREE.MeshStandardMaterial>();
    this.model.object.traverse((o) => {
      const material = (o as THREE.Mesh).material;
      if (material instanceof THREE.MeshStandardMaterial) materials.add(material);
    });
    // The X-ray's glass body takes the passing shadow as the body does.
    for (const material of this.model.nerves.materials) if (material instanceof THREE.MeshStandardMaterial) materials.add(material);
    for (const material of materials) shaded(material);
    this.root.add(this.model.object);
    parent.add(this.root);
    this.shadow = shadow ? new THREE.Mesh(new THREE.PlaneGeometry(1, 1).rotateX(-Math.PI / 2), flyShadowMaterial()) : null;
    if (this.shadow) {
      this.shadow.renderOrder = 1;
      parent.add(this.shadow);
    }
  }

  /** Places and poses the model for this frame; `songSide` is the wing it sings with (1 its left, -1 its right), `asleep` by the body's reckoning (five minutes still: rhythm.ts). */
  update(body: FlyBody, intent: Intent, eating: boolean, fullness: number, dt: number, songSide: 1 | -1 = 1, asleep = false,
    sensed?: BrainSenses, air?: Vec3, pantry?: Pantry) {
    poseOf(body, intent, eating, fullness, songSide, asleep, this.pose, sensed, air);
    const p = body.position, up = body.up, last = this.root.position;
    const planeChanged = p.y !== last.y || !this.#up.equals(up) ||
      (up.y !== 1 && (p.x !== last.x || p.z !== last.z));
    this.place(p, body.yaw, up);
    this.#pantry = pantry;
    if (body.onFeet) {
      const placed = this.#grounded !== body || this.#placement !== body.placement;
      this.#grounded = body;
      this.#placement = body.placement;
      // A pile encountered in transit can be gone by the time the fly stops.
      if (body.mode === "walking") this.#nearby = -1;
      const changed = body.mode === "standing" && this.#pilesChanged();
      if (placed || changed || planeChanged) {
        for (let leg = 0; leg < 6; leg++) {
          if (placed) this.#plant(leg);
          else this.#project(leg, changed);
        }
      }
    } else if (this.#grounded) {
      this.#grounded = null;
      this.#footHeight.fill(0);
    }
    this.model.update(this.pose, dt);
  }

  #pilesChanged() {
    const foods = this.#pantry?.foods, p = this.root.position;
    let count = 0, changed = false;
    if (foods) for (let i = 0; i < foods.length; i++) {
      const f = foods[i], pile = f.pile;
      if (!pile || (f.x - p.x) ** 2 + (f.z - p.z) ** 2 > (pile.reach + FLY_LENGTH) ** 2) continue;
      // A new drop can replace an eaten one with the same version.
      const slot = this.#piles[count++];
      // A room can announce a replacement before retiring the old drop.
      if (!slot) {
        this.#nearby = -1;
        return true;
      }
      if (slot.pile !== pile || slot.version !== pile.version) {
        slot.pile = pile;
        slot.version = pile.version;
        changed = true;
      }
    }
    changed ||= count !== this.#nearby;
    this.#nearby = count;
    return changed;
  }

  #plant(leg: number) {
    const feet = this.model.rig.gait.feet, i = leg * 3;
    const foot = this.#contacts[leg].set(feet[i] * FLY_LENGTH, 0, feet[i + 2] * FLY_LENGTH)
      .applyQuaternion(this.#q).add(this.root.position);
    const surface = this.#world.surface(foot.x, foot.z, scratchSurface, foot.y + 0.6);
    this.#surfaceY[leg] = surface.onTable && surface.y >= foot.y - 0.6 ? surface.y : -Infinity;
    this.#project(leg, true);
  }

  #project(leg: number, grainsChanged: boolean) {
    const foot = this.#contacts[leg], y = this.#surfaceY[leg];
    if (grainsChanged) foot.y = y + (this.#pantry && Number.isFinite(y) ? grainHeightAt(this.#pantry, foot.x, foot.z, y) : 0);
    // The tilted plane can move under a planted claw. Project its cached
    // contact again without looking up the terrain or reaching over a ledge.
    const p = this.root.position, up = this.#up;
    const h = (foot.x - p.x) * up.x + (foot.y - p.y) * up.y + (foot.z - p.z) * up.z;
    this.#footHeight[leg] = Number.isFinite(h) && h >= -0.6 ? Math.max(-0.1, Math.min(0.12, h / FLY_LENGTH)) : 0;
  }

  /** Puts the model where a fly is, facing `yaw` and tilted to `up`, with its shadow. */
  place(p: Vec3, yaw: number, up: Vec3) {
    this.root.position.set(p.x, p.y, p.z);
    this.#up.set(up.x, up.y, up.z);
    this.#yaw.setFromAxisAngle(AXIS_Y, yaw);
    this.#tilt.setFromUnitVectors(AXIS_Y, this.#up);
    // In the air the model pitches and rolls itself from the pose (the FlyModel contract); here only its heading and the ground's tilt.
    this.#q.copy(this.#tilt).multiply(this.#yaw);
    this.root.quaternion.copy(this.#q);

    const shadow = this.shadow;
    if (!shadow) return;
    const fade = flyShadow(this.#world, p, this.#yaw, shadow);
    shadow.visible = fade > 0.02;
    (shadow.material as THREE.MeshBasicMaterial).opacity = fade;
  }
}

/** How a fly is posed from what its body and its brain are doing (`songSide`: the wing it sings with, 1 its left, -1 its right; `asleep` by the body's reckoning), into `pose`. */
export function poseOf(body: FlyBody, intent: Intent, eating: boolean, fullness: number, songSide: 1 | -1, asleep: boolean,
  pose: FlyPose, sensed?: BrainSenses, air?: Vec3): FlyPose {
  const airborne = body.mode === "airborne";
  pose.speed = body.groundSpeed / FLY_LENGTH;
  pose.turn = body.turnRate;
  pose.airborne = airborne;
  pose.probing = body.onFeet ? body.probing : 0;
  pose.wings = airborne ? Math.max(intent.wingPose, Math.min(1, intent.wings * 1.2)) : intent.wingPose;
  pose.groom = !airborne && !intent.walking && !intent.backing ? intent.groom : 0;
  pose.feed = !airborne && intent.feeding ? Math.min(1, intent.feed * (eating ? 2 : 1.5)) : 0;
  pose.crouch = !airborne ? Math.min(1, intent.escape * 0.9) : 0;
  pose.sing = !airborne && intent.singing ? songSide * Math.min(1, intent.sing * 1.5) : 0;
  pose.sleep = asleep && !airborne ? 1 : 0;
  const v = body.velocity;
  // The body supplies trajectory and its last support plane, not a
  // visual landing command. This animation proxy adds no surface sensing.
  // van Breugel & Dickinson 2012 doi:10.1242/jeb.066498: legs extend in approach.
  pose.landing = airborne ? landingExtension(Math.max(0, body.position.y - body.surface.y), v.y) : 0;
  const horizontal = airborne ? Math.hypot(v.x, v.z) : 0;
  pose.flightSpeed = horizontal;
  pose.pitch = airborne ? Math.max(-0.6, Math.min(0.8, Math.atan2(v.y, Math.max(60, horizontal)) * 0.6)) : 0;
  pose.roll = airborne ? Math.max(-0.6, Math.min(0.6, -body.turnRate * 0.12)) : 0;
  pose.fullness = fullness;

  // The brain gets only wind strength. The antennae need the direction
  // the air is moving, including the puff and the place's own gusts.
  const standing = body.mode === "standing";
  if (standing && air && (air.x !== v.x || air.z !== v.z)) {
    const x = (air.x - v.x) / WIND_FULL_SPEED, z = (air.z - v.z) / WIND_FULL_SPEED;
    const s = Math.sin(body.yaw), c = Math.cos(body.yaw);
    pose.windAhead = Math.max(-1, Math.min(1, x * s + z * c));
    pose.windLeft = Math.max(-1, Math.min(1, x * c - z * s));
  } else pose.windAhead = pose.windLeft = 0;

  if (standing && sensed) {
    const left = Math.max(sensed.touchEyeLeft ?? 0, sensed.touchFrontLeft ?? 0);
    const right = Math.max(sensed.touchEyeRight ?? 0, sensed.touchFrontRight ?? 0);
    pose.touchHeadYaw = left - right;
    pose.touchHeadPitch = Math.max(left, right);
    pose.touchRear = sensed.touchAbdomen ?? 0;
    pose.touchBack = Math.max(sensed.touchNotum ?? 0, 0.65 * (sensed.touchWings ?? 0), 0.4 * pose.touchRear);
  } else pose.touchHeadYaw = pose.touchHeadPitch = pose.touchBack = pose.touchRear = 0;
  pose.bitter = sensed?.bitter ?? 0;
  pose.odorLeft = strongest(sensed?.odor?.left);
  pose.odorRight = strongest(sensed?.odor?.right);
  return pose;
}

function strongest(odor?: ArrayLike<number>): number {
  let peak = 0;
  if (odor) for (let i = 0; i < odor.length; i++) if (odor[i] > peak) peak = odor[i];
  return Math.min(1, peak);
}

/** The soft shadow under a fly, as a material: one for every fly's shadow. */
export function flyShadowMaterial() {
  return new THREE.MeshBasicMaterial({ map: (shadowMap ??= shadowTexture()), transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2 });
}

let shadowMap: THREE.Texture | null = null;

/**
 * Sets an object to be a fly's shadow on whatever is under it (not on what
 * is over it), softer and wider the higher it is, turned with its heading
 * (`yaw`). Returns how strong it is (0 to 1; 0 where there is nothing under
 * it).
 */
export function flyShadow(world: World, p: Vec3, yaw: THREE.Quaternion, shadow: THREE.Object3D): number {
  const surface = world.surface(p.x, p.z, scratchSurface, p.y);
  const height = Math.max(0, p.y - surface.y);
  const size = FLY_LENGTH * (1.1 + height * 0.02);
  shadow.position.set(p.x, surface.y + 0.02, p.z);
  scratchNormal.set(surface.normal.x, surface.normal.y, surface.normal.z);
  shadow.quaternion.setFromUnitVectors(AXIS_Y, scratchNormal).multiply(yaw);
  shadow.scale.set(size * 0.6, 1, size);
  return surface.onTable ? Math.max(0, 1 - height / 120) : 0;
}

const AXIS_Y = new THREE.Vector3(0, 1, 0);
const scratchSurface = createSurface();
const scratchNormal = new THREE.Vector3();

/** A bounded time-to-contact proxy for the pose, not a landing reflex. */
export function landingExtension(height: number, verticalSpeed: number): number {
  if (verticalSpeed >= 0 || height < 0 || height > 30) return 0;
  return Math.max(0, Math.min(1, (0.16 - height / -verticalSpeed) / 0.12));
}
