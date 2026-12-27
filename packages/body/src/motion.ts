// The fly's body in the world: where it is, which way it faces, walking on
// the table and the things on it (and under them), and flying between them.
//
// Where surfaces lie one above another (the floor, a chair seat, the table
// top over both), it stands on the one under its feet: walking, the highest
// within a step of them; in the air, the one it comes down onto. Its body
// takes FLY_HEIGHT of room over its feet, walking or flying: an underside
// lower than that is in its way, one higher is no obstacle.
//
// Movement starts with the brain (an Intent from behavior.ts). What the body
// adds, because the model has no way to produce it, is listed here and in the
// README:
//
// - Physics: it stays on the surface it walks on, slides along what it walks
//   into, falls off ledges, and in the air has weight, drag and its wings'
//   force, and bounces off what it flies into, an underside included. Its
//   head, abdomen and legs keep out of what they reach (#clear), which can
//   turn it between things too close for it as it faces (#turnToFit). A
//   take-off is the escape command's, forward or backward by the brain's
//   `lean` (behavior.ts, ESCAPE_ON). In the air it turns to face its course
//   (VANE_RATE).
// - Flight itself, once its feet are off the ground, is held up by the
//   tarsal reflex in behavior.ts (TARSAL_ONSET), not the brain.
// - Staying in the world: it doesn't walk off the table, and in the air is
//   drawn back toward it near the edges of the world, sliding round
//   anything standing in its way back.
// - Turning away from a wall it has been pressed against, facing it, for
//   WALL_PATIENCE seconds. The brain feels the wall on its antennae, stops
//   and grooms them, but nothing in the model turns it away or backs it off
//   (a real fly's touched antenna drives MDN and turns it from that side;
//   here no antennal sensory neuron reaches MDN or the far side's DNa02
//   through more than a couple of dozen synapses: packages/brain/README.md,
//   A push on an antenna → backing away, or turning from it).
// - Landing: touching down on something it can stand on puts it on its feet.
// - Lining its mouth up with food the brain has already decided to eat
//   (FEED_ALIGN): stopping is the brain's doing, the last shuffle isn't.

import type { Food, RayHit, Surface, Vec3, World } from "@fly/world";
import { TOUCH, createGrainPoint, createSurface, inside, nearestGrain, sideNormal, solidBottom, topHeight } from "@fly/world";
import type { Intent } from "./behavior.ts";
import { ease } from "./behavior.ts";

/** The fly's length, mm. The model is 1 unit long and is scaled to this. */
export const FLY_LENGTH = 2.5;
/** Points on the body, in body lengths along its heading and up from its feet. */
export const HEAD_AHEAD = 0.42;
export const HEAD_UP = 0.3;
export const MOUTH_AHEAD = 0.5;
export const MOUTH_UP = 0.08;
/** The room its body takes over its feet, mm: up to its folded wings. More than a step. */
export const FLY_HEIGHT = 1.3;
/** An exact fit still counts when independently rounded surfaces differ by a touch. */
export const MIN_HEADROOM = FLY_HEIGHT - TOUCH;
/**
 * How far the body reaches from its feet, in body lengths: its head's front
 * and its abdomen's tip, ahead and behind, and its thorax's sides, from
 * BODY_LOW over its feet up to FLY_HEIGHT; and, on its feet, where each of
 * its six feet stands ([ahead, left] pairs, as packages/fly's model stands).
 * The column over its feet keeps out of everything as it moves; these are
 * then kept out of every side (BODY_REACH first, FEET_REACH after it).
 */
export const BODY_REACH = [0.5, 0, -0.5, 0, 0.135, 0.16, 0.135, -0.16] as const;
export const FEET_REACH = [0.66, 0.27, 0.66, -0.27, 0.1, 0.53, 0.1, -0.53, -0.34, 0.38, -0.34, -0.38] as const;
const REACH = [...BODY_REACH, ...FEET_REACH];
const reachOf = (reach: readonly number[]) => Math.max(...reach.map((_, k) => (k % 2 ? 0 : Math.hypot(reach[k], reach[k + 1]))));
/** The farthest its body, and its body and feet, reach from its feet, in body lengths. */
const BODY_RADIUS = reachOf(BODY_REACH);
const FEET_RADIUS = Math.max(BODY_RADIUS, reachOf(FEET_REACH));
/** The underside of its thorax over its feet, in body lengths. */
export const BODY_LOW = 0.18;
/** Highest step (mm) its legs take in their stride. */
export const STEP_UP = 0.9;
/** A drop deeper than this (mm) is a ledge it falls from. */
export const STEP_DOWN = 0.9;
/** It can stand on slopes up to this steep (cosine of the angle from level). */
export const MAX_SLOPE_COS = Math.cos((65 * Math.PI) / 180);
const MAX_SLOPE_TAN = Math.tan((65 * Math.PI) / 180);
/** Gravity, mm/s². */
export const GRAVITY = 9810;
/** Lift and forward thrust from the wings at full drive, mm/s². Wings at 0.6 hold its weight. */
export const LIFT = GRAVITY / 0.6;
export const THRUST = 3200;
/** Air drag, 1/s: a fly without its wings falls at GRAVITY / DRAG. */
export const DRAG = 7;
/** A take-off's speed, mm/s, upward and away, from the weakest to the strongest. */
export const TAKEOFF_UP = [380, 620] as const;
export const TAKEOFF_AWAY = [160, 340] as const;
/**
 * In the air it turns to face the way it is going through the air, at up to
 * VANE_RATE (1/s, of the angle between) once it moves at VANE_SPEED (mm/s) or
 * more, and the brain's `turn` steers on top. A fly's thrust is along its
 * body, and it flies forwards: a take-off's jump backward, which leaves it
 * facing where it faced, would otherwise have its wings carry it straight
 * back.
 */
export const VANE_RATE = 8;
export const VANE_SPEED = 150;
/** In the air, past the table's edge (or above the place's ceiling), it's drawn back this hard per mm, mm/s². */
export const AIR_PULL = 40;
/** Seconds pressed against a wall it faces before the body turns it away. */
export const WALL_PATIENCE = 2;
/** Turning away from a wall, rad/s, and how far it turns (rad). */
export const WALL_TURN = 2;
export const WALL_AWAY = 2.2;
/** Shuffling to bring its mouth to food it is eating, mm/s, and how close (mm) is close enough. */
export const FEED_ALIGN_SPEED = 4;
export const FEED_ALIGN_SLOP = 0.25;
/** A shrinking speck needs finer aim than a pool, down to the width of the mouth tip. */
export const GRAIN_SLOP = 0.035;

export type BodyMode = "standing" | "walking" | "airborne";

export type BodyEvents = {
  /** It left the ground this frame (a take-off, or walking off a ledge). */
  tookOff: boolean;
  jumped: boolean;
  landed: boolean;
  /** It hit something in the air this frame, with the speed it hit at (mm/s). */
  hit: number;
  /** The way out of what it hit hardest this frame, a unit vector: it hit it with the side of its body facing the other way. */
  readonly hitFrom: Vec3;
};

/** What the world does to the body this frame, besides the brain. */
export type Forces = {
  /** The air's own velocity around the fly (a breeze or a puff), mm/s. */
  air: Vec3;
  /** Food it is eating, to line its mouth up with. */
  meal: Food | null;
};

const v3 = (x = 0, y = 0, z = 0): Vec3 => ({ x, y, z });

/**
 * The body a flight sweeps is a hair shorter than the room it keeps (mm
 * less): stopped FLY_HEIGHT below an underside, its next sweep starts clear
 * of it rather than inside it.
 */
const SLACK = 1e-4;
/** How far (mm) past a side #clear sets what its body reaches, so the next frame's rays start clear of it. */
const CLEAR = 1e-5;
const CLEAR_PASSES = 3;
/** A quarter turn either way first, then the intervening headings in a crooked gap. */
const FIT_TURNS = [4, -4, 2, -2, 1, -1, 3, -3].map(k => k * Math.PI / 8);
/** The longest step (mm) #clear moves it on its feet at a time. */
const PUSH_STEP = 0.3;
/** How many stairs #clear looks up past, on its feet, for a wall beyond them. */
const STAIRS = 3;
/** What one of #clear's looks found. */
const CLEARED = 0;
const MOVED = 1;
const STUCK = 2;

export class FlyBody {
  readonly position: Vec3;
  /** Radians about +y: the fly faces (sin yaw, 0, cos yaw). Its left is (cos yaw, 0, −sin yaw). */
  yaw: number;
  /** Velocity, mm/s: through the air when airborne, over the surface when walking. */
  readonly velocity = v3();
  mode: BodyMode = "standing";
  /** The surface's normal under its feet, eased, for tilting the pose. */
  readonly up = v3(0, 1, 0);
  /** The surface it stands on. */
  readonly surface: Surface = createSurface();
  /** A new stance invalidates the view's foot contacts, even between two grounded frames. */
  placement = 0;
  /** Pressed against something it is facing (its head is at a wall). */
  blocked = false;
  readonly events: BodyEvents = { tookOff: false, jumped: false, landed: false, hit: 0, hitFrom: { x: 0, y: 1, z: 0 } };
  /** Speed over the ground last frame, mm/s, along its heading (negative backing). */
  groundSpeed = 0;
  /** Its yaw rate last frame, rad/s. */
  turnRate = 0;
  /**
   * How hard its wings beat after its last step, 0 to 1, as their own strain
   * sensors feel it (the brain's `wingbeat`): in the air the drive it flew
   * with (Intent.wings); on its feet only as far as the pose opens them
   * (Intent.wingPose), so 0 with them folded; 0 in the step it lands in, as
   * tarsal contact stops a fly's wings.
   */
  wingbeat = 0;
  #world: World;
  #pressed = 0;
  #awayLeft = 0;
  #awayDir = 1;
  #probe = createSurface();
  #before = createSurface();
  #wall = v3();
  /** The side its front was kept out of last frame, walking into it (see #clear), if it was. */
  #facing = v3();
  #front = false;
  /** The way #clear last pushed it. */
  #pushed = v3(1);
  /** The sides it can brace against, one horizontal normal per reach point. */
  #sides = new Float64Array(REACH.length);
  /** Where, facing which way and how, the last clearance check ended (y NaN: nowhere). */
  #cleared = v3(NaN);
  #clearedYaw = 0;
  #clearedOnFeet = false;
  /** No better stance fitted. This result is only for rest, never clearance for a move. */
  #restOnly = false;
  /** The world's version then: something in it that moves (a fingertip) may have come into its reach since. */
  #clearedVersion = -1;
  #inward = v3();
  #flightOrigin = v3();
  #flightDir = v3();
  #flightHit: RayHit = { point: v3(), normal: v3(), solid: -1, t: 0 };

  /** Standing at `start`: on the surface there at or below its `y` (the highest, if left out). */
  constructor(world: World, start: { x: number; z: number; yaw: number; y?: number }) {
    this.#world = world;
    world.surface(start.x, start.z, this.surface, start.y);
    this.position = v3(start.x, this.surface.y, start.z);
    this.yaw = start.yaw;
  }

  get onFeet() {
    return this.mode !== "airborne";
  }

  /** Animation only. The pause belongs to the existing turn-away reflex. */
  get probing() {
    return this.onFeet && this.blocked && this.#pressed > 0 && this.#awayLeft <= 0 ? ease(6, this.#pressed) : 0;
  }

  forward(out: Vec3): Vec3 {
    out.x = Math.sin(this.yaw);
    out.y = 0;
    out.z = Math.cos(this.yaw);
    return out;
  }

  /** A point on the body: `ahead` and `up` in body lengths, `left` too. */
  point(ahead: number, up: number, left: number, out: Vec3): Vec3 {
    const s = Math.sin(this.yaw);
    const c = Math.cos(this.yaw);
    const L = FLY_LENGTH;
    out.x = this.position.x + (s * ahead + c * left) * L;
    out.y = this.position.y + up * L;
    out.z = this.position.z + (c * ahead - s * left) * L;
    return out;
  }

  /** It hit something at `speed` (mm/s) whose way out is the unit vector (nx, ny, nz): kept if it is the hardest hit this frame. */
  hitAgainst(speed: number, nx: number, ny: number, nz: number) {
    const ev = this.events;
    if (!(speed > ev.hit)) return;
    ev.hit = speed;
    ev.hitFrom.x = nx;
    ev.hitFrom.y = ny;
    ev.hitFrom.z = nz;
  }

  /** Puts the fly somewhere, standing on the surface there at or below `y` (the highest, if left out). */
  place(x: number, z: number, yaw: number, y?: number) {
    this.placement++;
    this.#world.surface(x, z, this.surface, y);
    this.position.x = x;
    this.position.z = z;
    this.position.y = this.surface.y;
    this.yaw = yaw;
    this.velocity.x = this.velocity.y = this.velocity.z = 0;
    this.mode = "standing";
    this.blocked = false;
    this.groundSpeed = this.turnRate = this.wingbeat = 0;
    this.#pressed = this.#awayLeft = 0;
    this.#cleared.y = NaN;
    this.events.tookOff = this.events.jumped = this.events.landed = false;
    this.events.hit = 0;
    this.#easeUp(this.surface.normal, 1);
  }

  step(intent: Intent, forces: Forces, dt: number) {
    const ev = this.events;
    ev.tookOff = false;
    ev.jumped = false;
    ev.landed = false;
    ev.hit = 0;
    if (!(dt > 0) || !Number.isFinite(dt)) return;
    if (this.mode !== "airborne" && intent.takeOff !== null) this.#takeOff(intent.takeOff, intent.takeOffAhead);
    const flying = this.mode === "airborne";
    // Long frames must not destabilize drag or skip a wall between samples.
    const steps = dt <= 1 / 60 ? 1 : Math.ceil(dt / (1 / 60));
    const h = dt / steps;
    for (let i = 0; i < steps; i++) this.#move(intent, forces, h, i === 0 && ev.jumped);
    this.wingbeat = this.mode === "airborne" ? intent.wings : flying ? 0 : intent.wingPose;
  }

  #move(intent: Intent, forces: Forces, dt: number, launching: boolean) {
    const p = this.position;
    const x = p.x;
    const y = p.y;
    const z = p.z;
    const yaw = this.yaw;
    const walking = this.mode !== "airborne";
    const tookOff = this.events.tookOff;
    const landed = this.events.landed;
    const resting = walking && this.#walk(intent, forces, dt);
    if (!walking) this.#fly(intent, forces, dt);
    // On touchdown try turning on the support before letting a push take it off the edge.
    if (!walking && this.onFeet && this.#turnToFit(intent, true)) return;
    if (!resting && !this.#clear(intent) && !this.#turnToFit(intent)) {
      // A push clear of one side may put it into the other. Never keep a
      // failed turn or the last push just because it ran out of tries.
      this.events.tookOff = tookOff;
      if (walking || launching) {
        // The pose it left was on its feet. A squashed jump can come
        // straight back down there even where it cannot fit in flight.
        this.mode = "standing";
        this.turnRate = 0;
        this.#world.surface(x, z, this.surface, y);
        if (launching) this.#land(this.surface);
      } else {
        this.events.landed = landed;
        if (p.y < y && this.#descendPastEdge(intent, x, y, z)) return;
        this.mode = "airborne";
        // It can still fly across a gap it couldn't descend into.
        p.y = this.#within(p.x, p.z, p.y, y);
        if (this.velocity.y < 0) {
          this.hitAgainst(-this.velocity.y, 0, 1, 0);
          this.velocity.y = 0;
        }
        if (this.#clear(intent)) return;
      }
      p.x = x;
      p.y = y;
      p.z = z;
      this.yaw = yaw;
      // A moving obstacle can require a turn even back where it stood.
      // Keep the original stance if none of the turns fit.
      if (this.onFeet && !this.#turnToFit(intent, true)) this.#rememberPose(true);
    }
    if (!walking || !this.onFeet) return;
    // What it made of the way over the ground, after anything its body was kept out of.
    const mx = p.x - x;
    const mz = p.z - z;
    const moved = (mx * Math.sin(this.yaw) + mz * Math.cos(this.yaw)) / dt;
    this.groundSpeed = Number.isFinite(moved) ? moved : 0;
    this.mode = Math.abs(this.groundSpeed) > 0.2 || Math.abs(this.turnRate) > 0.2 ? "walking" : "standing";
    this.velocity.x = mx / dt;
    this.velocity.y = 0;
    this.velocity.z = mz / dt;
    this.#easeUp(this.surface.normal, dt);
  }

  /**
   * Its feet can fall into a pocket too narrow for its body. Sweep sideways
   * to the lip under its body or a foot. If there is no footing there, it
   * can still slip partway down through a clear opening beside the lip.
   */
  #descendPastEdge(intent: Intent, x: number, y: number, z: number): boolean {
    const p = this.position;
    const ox = p.x, oy = p.y, oz = p.z;
    const tookOff = this.events.tookOff;
    const yaw = this.yaw;
    const s = Math.sin(yaw);
    const c = Math.cos(yaw);
    for (let k = 0; k < REACH.length; k += 2) {
      const dx = (s * REACH[k] + c * REACH[k + 1]) * FLY_LENGTH;
      const dz = (c * REACH[k] - s * REACH[k + 1]) * FLY_LENGTH;
      const edge = this.#world.surface(x + dx, z + dz, this.#probe, y + BODY_LOW * FLY_LENGTH);
      const across = Math.max(y, edge.y);
      if (!edge.onTable || edge.underside - across < MIN_HEADROOM) continue;
      if (this.#world.underside(x, z, y) - across < MIN_HEADROOM) continue;
      p.x = x;
      p.y = across;
      p.z = z;
      if (!this.#slide(dx, dz)) continue;
      this.yaw = yaw;
      if (edge.y <= oy + TOUCH || edge.normal.y < MAX_SLOPE_COS) {
        // Repeating the blocked drop onto the same floor can leave it hovering.
        // Slip partway down instead, only where the whole body fits.
        p.y = Math.max(edge.y, (y + oy) / 2, y - STEP_DOWN);
        if (p.y >= y - TOUCH) continue;
        this.mode = "airborne";
        if ((this.#clear(intent) || this.#turnToFit(intent)) && p.y < y - TOUCH) return true;
        continue;
      }
      p.y = edge.y;
      this.mode = "standing";
      copySurface(edge, this.surface);
      if ((this.#clear(intent) || this.#turnToFit(intent)) && this.onFeet) {
        this.#land(this.surface);
        return true;
      }
      this.events.tookOff = tookOff;
    }
    p.x = ox;
    p.y = oy;
    p.z = oz;
    this.yaw = yaw;
    return false;
  }

  /** Try along the slot either way, then across it. Keeping its footing, try the original stance first. */
  #turnToFit(intent: Intent, keepFooting = false): boolean {
    const p = this.position;
    const x = p.x;
    const y = p.y;
    const z = p.z;
    const yaw = this.yaw;
    const mode = this.mode;
    const tookOff = this.events.tookOff;
    copySurface(this.surface, this.#before);
    let nearer = yaw;
    for (let k = keepFooting ? -1 : 0; k < FIT_TURNS.length + 2; k++) {
      if (k === 0) {
        const along = Math.atan2(-this.#pushed.z, this.#pushed.x);
        nearer = Math.abs(wrap(along - yaw)) <= Math.PI / 2 ? along : along + Math.PI;
      }
      if (k >= 0) this.yaw = wrap(k < 2 ? nearer + k * Math.PI : yaw + FIT_TURNS[k - 2]);
      if (this.#clear(intent) && (!keepFooting || this.onFeet)) return true;
      p.x = x;
      p.y = y;
      p.z = z;
      this.mode = mode;
      this.events.tookOff = tookOff;
      copySurface(this.#before, this.surface);
    }
    this.yaw = yaw;
    return false;
  }

  /**
   * Keeps what its body reaches (BODY_REACH, and FEET_REACH on its feet)
   * out of the sides of things: its feet's column alone would let a fly
   * flying at a pane, or turning by a wall, put its head or its legs through
   * it. Each point's ray out from over its feet meets the side it would go
   * into, and the body is moved back out of the deepest, square to each
   * side, as far as it can move; in the air it bounces off as its feet do.
   * Moved out of one side into another (a corner), it looks again, up to
   * CLEAR_PASSES times.
   */
  #clear(intent: Intent): boolean {
    this.#front = false;
    // The world stands still but for what moves (its version): a body where it was clear last time, as it was, still is (a fly at rest).
    if (!this.#restOnly && this.#samePose()) return true;
    for (let pass = 0; pass < CLEAR_PASSES; pass++) {
      const result = this.#clearOnce(intent);
      if (result === MOVED) continue;
      if (result === CLEARED) this.#rememberPose(false);
      else this.#cleared.y = NaN;
      return result === CLEARED;
    }
    this.#cleared.y = NaN;
    return false;
  }

  #rememberPose(restOnly: boolean) {
    const p = this.position;
    const c = this.#cleared;
    c.x = p.x;
    c.y = p.y;
    c.z = p.z;
    this.#clearedYaw = this.yaw;
    this.#clearedOnFeet = this.onFeet;
    this.#clearedVersion = this.#world.version;
    this.#restOnly = restOnly;
  }

  #samePose() {
    const p = this.position;
    const c = this.#cleared;
    return c.y === p.y && c.x === p.x && c.z === p.z && this.#clearedYaw === this.yaw && this.#clearedOnFeet === (this.mode !== "airborne") && this.#clearedVersion === this.#world.version;
  }

  /** One look for #clear: whether its body was clear, it moved it, or it couldn't. */
  #clearOnce(intent: Intent): number {
    const world = this.#world;
    const p = this.position;
    const s = Math.sin(this.yaw);
    const c = Math.cos(this.yaw);
    const L = FLY_LENGTH;
    const onFeet = this.mode !== "airborne";
    const origin = this.#flightOrigin;
    const dir = this.#flightDir;
    const hit = this.#flightHit;
    // On its feet, it meets only what rises past a step, which it would step up onto; in the air, all its body meets.
    const low = onFeet ? STEP_UP + 1e-6 : BODY_LOW * L;
    const near = world.gather(p.x, p.z, (onFeet ? FEET_RADIUS : BODY_RADIUS) * L, p.y + low, p.y + FLY_HEIGHT);
    if (near === 0 || (near === 1 && onFeet && rounded(world, world.gathered(0), this.surface.solid))) return CLEARED;
    let px = 0;
    let pz = 0;
    let py = 0;
    let bodyX = 0;
    let bodyZ = 0;
    let sides = 0;
    let pinched = false;
    for (let k = 0, n = onFeet ? REACH.length : BODY_REACH.length; k < n; k += 2) {
      const foot = k >= BODY_REACH.length;
      if (k === BODY_REACH.length) {
        bodyX = px;
        bodyZ = pz;
      }
      const ahead = REACH[k];
      const left = REACH[k + 1];
      const ox = (s * ahead + c * left) * L;
      const oz = (c * ahead - s * left) * L;
      const length = Math.hypot(ox, oz);
      origin.x = p.x;
      origin.y = p.y + low;
      origin.z = p.z;
      dir.x = ox / length;
      dir.y = 0;
      dir.z = oz / length;
      // A side, or a top too steep to stand on (a pot's inside), is a wall to it. On its feet, a top it could walk
      // up is not, nor a side no higher than a step over what is before it, a stair it would step up (the clock's
      // slices): it looks on from the stair's top. Flying level or rising it can ride up over a walkable top.
      let from = 0;
      let wall = false;
      for (let stair = 0; stair <= STAIRS; stair++) {
        if (!world.raycastNear(origin, dir, hit, length - from, foot ? 0 : Math.max(0, p.y + FLY_HEIGHT - SLACK - origin.y))) break;
        // In a slot narrower than its stance it can fold its legs against
        // opposing sides. Even a slope it could climb can brace a leg.
        if (onFeet && stair === 0 && !pinched) {
          const level = Math.hypot(hit.normal.x, hit.normal.z);
          if (level > 1e-9) {
            const nx = hit.normal.x / level;
            const nz = hit.normal.z / level;
            for (let j = 0; j < sides; j += 2) {
              if (nx * this.#sides[j] + nz * this.#sides[j + 1] < -0.5) pinched = true;
            }
            this.#sides[sides++] = nx;
            this.#sides[sides++] = nz;
          }
        }
        if (hit.normal.y >= MAX_SLOPE_COS) {
          if (onFeet) break;
          // During a fall, lifting the thorax back up the slope can hold
          // the fly in the air forever. Let it slide downhill instead.
          if (this.velocity.y >= 0) {
            const rise = this.#rise(hit.solid, origin, dir, hit.t, length - from);
            if (world.underside(p.x, p.z, p.y) - (p.y + rise) >= MIN_HEADROOM) {
              py = Math.max(py, rise);
              break;
            }
          }
        }
        if (onFeet && hit.normal.y === 0 && stair < STAIRS) {
          const ground = world.heightAt(hit.point.x - dir.x * 1e-3, hit.point.z - dir.z * 1e-3, origin.y);
          const top = topHeight(world.solids[hit.solid], hit.point.x + dir.x * 1e-3, hit.point.z + dir.z * 1e-3);
          if (top - ground <= STEP_UP) {
            from += hit.t + 1e-3;
            origin.x = hit.point.x + dir.x * 1e-3;
            origin.y = top + STEP_UP + 1e-6;
            origin.z = hit.point.z + dir.z * 1e-3;
            continue;
          }
        }
        wall = true;
        break;
      }
      if (foot && pinched) {
        px = bodyX;
        pz = bodyZ;
        break;
      }
      if (!wall) continue;
      const level = Math.hypot(hit.normal.x, hit.normal.z);
      if (level < 1e-9) continue;
      const nx = hit.normal.x / level;
      const nz = hit.normal.z / level;
      const into = (length - from - hit.t) * -(dir.x * nx + dir.z * nz);
      const depth = into + CLEAR - (px * nx + pz * nz);
      if (depth > 0) {
        px += nx * depth;
        pz += nz * depth;
      }
    }
    if (py > 0) {
      p.y += py;
      if (px === 0 && pz === 0) return MOVED;
    }
    if (px === 0 && pz === 0) return CLEARED;
    const length = Math.hypot(px, pz);
    const nx = px / length;
    const nz = pz / length;
    this.#pushed.x = nx;
    this.#pushed.z = nz;
    const facing = s * nx + c * nz;
    if (onFeet) {
      // Its front at a wall it walks into: pressed against it, as at its head (WALL_PATIENCE).
      if (facing < -0.5 && intent.speed > 0) {
        this.blocked = this.#front = true;
        this.#facing.x = nx;
        this.#facing.z = nz;
      }
      // In short steps, as it would walk there: up a slope it can climb, a long push at once would rise past a step.
      const pieces = Math.ceil(length / PUSH_STEP);
      for (let k = 0; k < pieces; k++) {
        const moved = this.#tryMove(px / pieces, pz / pieces, true);
        if (moved === "blocked") return k > 0 ? MOVED : STUCK;
        if (moved === "fell") return MOVED;
      }
      return MOVED;
    }
    const v = this.velocity;
    const into = v.x * nx + v.z * nz;
    if (into < 0) {
      v.x -= into * nx * 1.4;
      v.z -= into * nz * 1.4;
      this.hitAgainst(-into, nx, 0, nz);
      this.blocked ||= facing < -0.3;
    }
    return this.#slide(px, pz) ? MOVED : STUCK;
  }

  /** How far up a ray at `origin` must go to pass over solid `i` between `from` and `to` along it, mm. */
  #rise(i: number, origin: Vec3, dir: Vec3, from: number, to: number) {
    const solid = this.#world.solids[i];
    let top = -Infinity;
    for (let k = 0; k <= 4; k++) {
      const t = from + ((to - from) * k) / 4;
      const x = origin.x + dir.x * t;
      const z = origin.z + dir.z * t;
      if (inside(solid.footprint, x, z)) top = Math.max(top, topHeight(solid, x, z));
    }
    return top - origin.y + CLEAR;
  }

  #takeOff(strength: number, ahead: 1 | -1) {
    const ev = this.events;
    const ax = Math.sin(this.yaw) * ahead;
    const az = Math.cos(this.yaw) * ahead;
    const up = TAKEOFF_UP[0] + (TAKEOFF_UP[1] - TAKEOFF_UP[0]) * strength;
    const away = TAKEOFF_AWAY[0] + (TAKEOFF_AWAY[1] - TAKEOFF_AWAY[0]) * strength;
    this.velocity.x = ax * away;
    this.velocity.y = up;
    this.velocity.z = az * away;
    this.mode = "airborne";
    ev.tookOff = true;
    ev.jumped = true;
  }

  /** True if still resting in the same tight spot after accounting for feeding and turning away. */
  #walk(intent: Intent, forces: Forces, dt: number): boolean {
    const world = this.#world;
    const p = this.position;
    let speed = intent.speed;
    let yawRate = intent.yawRate;

    // Lining up with food it has decided to eat: the body's, see the top of the file.
    if (forces.meal && intent.feeding) {
      const mouth = this.point(MOUTH_AHEAD, 0, 0, scratchA);
      const grain = forces.meal.pile && nearestGrain(forces.meal, mouth.x, mouth.z, speck);
      const target = grain ? speck : forces.meal;
      const dx = target.x - mouth.x;
      const dz = target.z - mouth.z;
      const close = grain ? GRAIN_SLOP : forces.meal.r * 0.5 + FEED_ALIGN_SLOP;
      if (Math.hypot(dx, dz) > close) {
        const fx = Math.sin(this.yaw);
        const fz = Math.cos(this.yaw);
        const along = dx * fx + dz * fz;
        speed = Math.max(-FEED_ALIGN_SPEED, Math.min(FEED_ALIGN_SPEED, along / dt));
        // A fine correction mustn't carry the mouth past a crystal in one step.
        const leftOf = dx * fz - dz * fx;
        const turn = grain ? Math.atan2(leftOf, MOUTH_AHEAD * FLY_LENGTH) / dt : Math.atan2(leftOf, Math.max(0.1, along)) * 4;
        yawRate = Math.max(-2, Math.min(2, turn));
      } else {
        speed = 0;
        yawRate = 0;
      }
    }

    // Pressed against a wall it faces for a while: the body turns it away.
    if (this.#awayLeft > 0) {
      this.#awayLeft -= dt;
      yawRate = this.#awayDir * WALL_TURN;
      speed = 0;
    } else {
      if (this.blocked && speed > 0) this.#pressed += dt;
      else this.#pressed = 0;
      if (this.#pressed >= WALL_PATIENCE && this.#pressedBy(p)) {
        // Turn the way that brings its heading round to the wall's outward normal soonest, about a third of a turn.
        const leftOf = this.#wall.x * Math.cos(this.yaw) - this.#wall.z * Math.sin(this.yaw);
        this.#awayDir = leftOf >= 0 ? 1 : -1;
        this.#awayLeft = WALL_AWAY / WALL_TURN;
        this.#pressed = 0;
      }
    }

    this.turnRate = yawRate;
    this.blocked = false;
    if (this.#restOnly && speed === 0 && yawRate === 0 && this.#samePose()) return true;
    this.yaw = wrap(this.yaw + yawRate * dt);
    const fx = Math.sin(this.yaw);
    const fz = Math.cos(this.yaw);
    let mx = fx * speed * dt;
    let mz = fz * speed * dt;
    if (mx !== 0 || mz !== 0) {
      const result = this.#tryMove(mx, mz);
      if (result === "blocked") {
        // Slide along what's in the way.
        const ahead = scratchA;
        ahead.x = p.x + mx + fx * HEAD_AHEAD * FLY_LENGTH * Math.sign(speed);
        ahead.z = p.z + mz + fz * HEAD_AHEAD * FLY_LENGTH * Math.sign(speed);
        if (world.wallNormal(ahead.x, ahead.z, p.y + STEP_UP, this.#wall, p.y + MIN_HEADROOM)) {
          const into = mx * this.#wall.x + mz * this.#wall.z;
          if (into < 0) {
            mx -= into * this.#wall.x;
            mz -= into * this.#wall.z;
          }
          // Facing into it: the antennae are at the wall.
          this.blocked = fx * this.#wall.x + fz * this.#wall.z < -0.5 && speed > 0;
          this.#tryMove(mx, mz);
        }
      }
    }
    return false;
  }

  /** What it is pressed against, facing it, into #wall: the wall at its head, or the side its front was kept out of. */
  #pressedBy(p: Vec3) {
    if (this.#world.wallNormal(this.point(HEAD_AHEAD + 0.2, 0, 0, scratchA).x, scratchA.z, p.y + STEP_UP, this.#wall, p.y + MIN_HEADROOM)) return true;
    if (!this.#front) return false;
    this.#wall.x = this.#facing.x;
    this.#wall.y = 0;
    this.#wall.z = this.#facing.z;
    return true;
  }

  /**
   * Moves over the surface by (mx, mz) if it can: "moved", "blocked", or "fell" off a ledge. Pushed out of
   * something (`pushed`), what its head and tail reach is #clear's to keep out, not the move's.
   */
  #tryMove(mx: number, mz: number, pushed = false): "moved" | "blocked" | "fell" {
    const world = this.#world;
    const p = this.position;
    const x = p.x + mx;
    const z = p.z + mz;
    // The head (or the tail, backing up) mustn't go into anything either. A
    // wall is a rise of more than a step between points a third of the way
    // apart, beyond what the steepest slope it can stand on would climb; a
    // slope it can walk up is not one. An underside it fits beneath is not
    // one either, but one lower than its body is a wall, and so is the edge
    // of a slab at its head's height rather than its feet's.
    const length = Math.hypot(mx, mz);
    if (length > 0) {
      // A grazing path can enter and leave a corner between even tiny steps.
      const origin = this.#flightOrigin;
      origin.x = p.x;
      const low = STEP_UP + TOUCH;
      origin.y = p.y + low;
      origin.z = p.z;
      const dir = this.#flightDir;
      dir.x = mx / length;
      dir.y = 0;
      dir.z = mz / length;
      // A thin slab can clear the step but catch the top of the body between endpoints.
      const hit = world.raycast(origin, dir, this.#flightHit, length, MIN_HEADROOM - low);
      if (hit && hit.normal.y === 0) return "blocked";
    }
    if (length > 0 && !pushed) {
      const sign = mx * Math.sin(this.yaw) + mz * Math.cos(this.yaw) >= 0 ? 1 : -1;
      const reach = HEAD_AHEAD * FLY_LENGTH * sign;
      const allowed = STEP_UP + (Math.abs(reach) / 3) * MAX_SLOPE_TAN;
      let y = p.y;
      for (let k = 1; k <= 3; k++) {
        const hx = x + (Math.sin(this.yaw) * reach * k) / 3;
        const hz = z + (Math.cos(this.yaw) * reach * k) / 3;
        if (!world.onTable(hx, hz)) return "blocked";
        const ground = world.surface(hx, hz, this.#probe, y + allowed);
        const bottom = ground.solid < 0 ? 0 : solidBottom(world.solids[ground.solid]);
        if (bottom > y + STEP_UP) {
          if (bottom - y < MIN_HEADROOM) return "blocked";
          // The slope allowance can reach the top of a thin shelf. Check the step beneath it instead.
          world.surface(hx, hz, ground, y + STEP_UP);
        }
        y = Math.max(y, ground.y);
        if (ground.underside - y < MIN_HEADROOM) return "blocked";
      }
    }
    // What it stands on there is the highest surface within a step of its feet, with room over it for its body.
    const next = world.surface(x, z, this.#probe, p.y + STEP_UP);
    if (!next.onTable) return "blocked";
    if (next.underside - Math.max(p.y, next.y) < MIN_HEADROOM) return "blocked";
    const rise = next.y - p.y;
    if (rise > 0 && next.normal.y < MAX_SLOPE_COS) return "blocked";
    if (-rise > STEP_DOWN || next.normal.y < MAX_SLOPE_COS) {
      p.x = x;
      p.z = z;
      this.mode = "airborne";
      this.events.tookOff = true;
      return "fell";
    }
    p.x = x;
    p.y = next.y;
    p.z = z;
    copySurface(next, this.surface);
    return "moved";
  }

  #fly(intent: Intent, forces: Forces, dt: number) {
    const world = this.#world;
    const p = this.position;
    const v = this.velocity;
    // Facing its course, and steered by the brain: the body's, see VANE_RATE.
    const sx = v.x - forces.air.x;
    const sz = v.z - forces.air.z;
    const course = Math.hypot(sx, sz);
    const vane = course > 1e-6 ? wrap(Math.atan2(sx, sz) - this.yaw) * VANE_RATE * Math.min(1, course / VANE_SPEED) : 0;
    const yawRate = intent.airYawRate + vane;
    this.yaw = wrap(this.yaw + yawRate * dt);
    this.turnRate = yawRate;
    const fx = Math.sin(this.yaw);
    const fz = Math.cos(this.yaw);
    const w = intent.wings;
    // Weight, the wings' lift and thrust, drag through the moving air.
    let ax = fx * THRUST * w - DRAG * (v.x - forces.air.x);
    let ay = LIFT * w - GRAVITY - DRAG * (v.y - forces.air.y);
    let az = fz * THRUST * w - DRAG * (v.z - forces.air.z);
    // Drawn back into the world near its edges: the body's, see the top of the file.
    const out = world.beyond(p.x, p.z, this.#inward);
    if (out > 0) {
      ax += this.#inward.x * out * AIR_PULL;
      az += this.#inward.z * out * AIR_PULL;
    }
    const ceiling = world.place.ceiling;
    if (p.y > ceiling) ay -= (p.y - ceiling) * AIR_PULL;
    v.x += ax * dt;
    v.y += ay * dt;
    v.z += az * dt;
    const px = p.x;
    const py = p.y;
    const pz = p.z;
    p.x += v.x * dt;
    p.y += v.y * dt;
    p.z += v.z * dt;
    this.blocked = false;

    // Outside the floor it cannot fall below the edge while returning. Clamp
    // before sweeping, or that correction could lift it into an outside wall.
    if (!world.onTable(p.x, p.z) && p.y < 1) {
      p.y = 1;
      if (v.y < 0) v.y = 0;
    }

    // A fast fly can cross a pane between endpoints, even at normal frame times. Its
    // feet sweep the way it went, with its body over them.
    const distance = Math.hypot(p.x - px, p.y - py, p.z - pz);
    if (distance > 1e-9) {
      const origin = this.#flightOrigin;
      origin.x = px;
      origin.y = py + 1e-6;
      origin.z = pz;
      const dir = this.#flightDir;
      dir.x = (p.x - px) / distance;
      dir.y = (p.y - py) / distance;
      dir.z = (p.z - pz) / distance;
      const hit = world.raycast(origin, dir, this.#flightHit, distance, FLY_HEIGHT - SLACK);
      if (hit && hit.t <= distance) {
        if (hit.normal.y === 0) {
          p.x = px;
          p.z = pz;
          // Rolling back sideways must not leave its feet below the old surface, nor its body in what is over it.
          p.y = this.#within(px, pz, py, p.y);
          const into = v.x * hit.normal.x + v.z * hit.normal.z;
          if (into < 0) {
            v.x -= into * hit.normal.x * 1.4;
            v.z -= into * hit.normal.z * 1.4;
            this.hitAgainst(-into, hit.normal.x, 0, hit.normal.z);
            this.blocked = fx * hit.normal.x + fz * hit.normal.z < -0.3;
          }
        } else if (hit.normal.y < 0) {
          // Rose into an underside: its body kept just under it, bounced back down, and on along under it
          // the rest of the way unless something stands in that way.
          const y = solidBottom(world.solids[hit.solid]) - FLY_HEIGHT;
          if (v.y > 0) {
            this.hitAgainst(v.y, 0, -1, 0);
            v.y *= -0.4;
          }
          const hx = hit.point.x;
          const hz = hit.point.z;
          const rest = Math.hypot(p.x - hx, p.z - hz);
          if (rest > 1e-9) {
            origin.x = hx;
            origin.y = y + 1e-6;
            origin.z = hz;
            dir.x = (p.x - hx) / rest;
            dir.y = 0;
            dir.z = (p.z - hz) / rest;
            const stop = world.raycast(origin, dir, this.#flightHit, rest, FLY_HEIGHT - SLACK);
            if (stop) {
              p.x = hx;
              p.z = hz;
              const into = v.x * stop.normal.x + v.z * stop.normal.z;
              if (stop.normal.y === 0 && into < 0) {
                v.x -= into * stop.normal.x * 1.4;
                v.z -= into * stop.normal.z * 1.4;
                this.hitAgainst(-into, stop.normal.x, 0, stop.normal.z);
              }
            }
          }
          p.y = y;
        } else if (hit.normal.y >= MAX_SLOPE_COS && !world.onTable(hit.point.x, hit.point.z)) {
          // Keep sliding back across an outside wall's top, without perching on it.
          p.y = Math.max(p.y, hit.point.y);
        } else if (hit.normal.y >= MAX_SLOPE_COS) {
          p.x = hit.point.x;
          p.z = hit.point.z;
          p.y = hit.solid >= 0 ? topHeight(world.solids[hit.solid], p.x, p.z) : 0;
        }
      }
    }

    // What it has come down onto: within a step under its feet, or the top of what they went into (a slope
    // too steep to stand on, or more than a step); not something over it.
    const under = world.surface(p.x, p.z, this.#probe, Math.max(p.y + STEP_UP, world.topAbove(p.x, Math.max(p.y, 2 * TOUCH), p.z)));
    const onIt = (under.onTable || under.solid >= 0) && p.y <= under.y;
    const room = under.underside - Math.max(p.y, under.y);
    if (onIt && room >= MIN_HEADROOM && (py >= under.y - STEP_UP || world.heightAt(px, pz, py + STEP_UP) >= under.y - 1e-6)) {
      // Came down onto it from above.
      if (!under.onTable && under.normal.y >= MAX_SLOPE_COS) {
        p.y = under.y;
        if (v.y < 0) v.y = 0;
        this.groundSpeed = 0;
        this.#easeUp(levelUp, dt);
        return;
      }
      if (under.normal.y >= MAX_SLOPE_COS) {
        this.#land(under);
        return;
      }
      // Too steep to stand on: slides off it.
      p.y = under.y;
      const n = under.normal;
      const into = v.x * n.x + v.y * n.y + v.z * n.z;
      if (into < 0) {
        v.x -= into * n.x * 1.3;
        v.y -= into * n.y * 1.3;
        v.z -= into * n.z * 1.3;
      }
      this.hitAgainst(-into, n.x, n.y, n.z);
    } else if (onIt || room < MIN_HEADROOM) {
      // Flew into its side, or its body into something over it: back out, bounced off.
      const mx = p.x - px;
      const mz = p.z - pz;
      p.x = px;
      p.z = pz;
      p.y = this.#within(px, pz, py, p.y);
      const wall = this.#wall;
      if (world.wallNormal(p.x + v.x * dt, p.z + v.z * dt, p.y, wall, p.y + MIN_HEADROOM)) {
        const into = v.x * wall.x + v.z * wall.z;
        if (into < 0) {
          v.x -= into * wall.x * 1.4;
          v.z -= into * wall.z * 1.4;
          this.hitAgainst(-into, wall.x, 0, wall.z);
          this.blocked = fx * wall.x + fz * wall.z < -0.3;
        }
      } else {
        v.x *= -0.3;
        v.z *= -0.3;
      }
      // Beyond the floor, drawn back over it against something in the way, it slides round that rather than being held there.
      const held = world.onTable(px, pz) ? -1 : world.solidAt(px + mx, p.y + FLY_HEIGHT / 2, pz + mz);
      if (held >= 0) {
        sideNormal(world.solids[held].footprint, px, pz, wall);
        const along = mx * wall.x + mz * wall.z;
        this.#slide(mx - along * wall.x, mz - along * wall.z);
      }
    }
    this.groundSpeed = 0;
    // In the air its "up" follows level flight.
    this.#easeUp(levelUp, dt);
  }

  #land(under: Surface) {
    this.placement++;
    const v = this.velocity;
    this.hitAgainst(-v.y, under.normal.x, under.normal.y, under.normal.z);
    this.position.y = under.y;
    v.x = v.y = v.z = 0;
    this.mode = "standing";
    this.events.landed = true;
    copySurface(under, this.surface);
    this.#easeUp(under.normal, 1);
  }

  /** Moves it level by (mx, mz) in the air, if nothing is in the way and there is room for its body there. */
  #slide(mx: number, mz: number): boolean {
    const world = this.#world;
    const p = this.position;
    const length = Math.hypot(mx, mz);
    if (length < 1e-9) return false;
    const origin = this.#flightOrigin;
    origin.x = p.x;
    origin.y = p.y + 1e-6;
    origin.z = p.z;
    const dir = this.#flightDir;
    dir.x = mx / length;
    dir.y = 0;
    dir.z = mz / length;
    if (world.raycast(origin, dir, this.#flightHit, length, FLY_HEIGHT - SLACK)) return false;
    if (world.underside(p.x + mx, p.z + mz, p.y) - p.y < MIN_HEADROOM) return false;
    p.x += mx;
    p.z += mz;
    return true;
  }

  /** A height at (x, z) as near `to` as the air it was in at `from` allows: on the surface under it or above, its body clear of what is over it. */
  #within(x: number, z: number, from: number, to: number) {
    const s = this.#world.surface(x, z, this.#probe, from + STEP_UP);
    return Math.max(s.y, Math.min(to, s.underside - FLY_HEIGHT));
  }

  #easeUp(normal: Vec3, dt: number) {
    const k = dt >= 1 ? 1 : ease(10, dt);
    const u = this.up;
    u.x += (normal.x - u.x) * k;
    u.y += (normal.y - u.y) * k;
    u.z += (normal.z - u.z) * k;
    const l = Math.hypot(u.x, u.y, u.z) || 1;
    u.x /= l;
    u.y /= l;
    u.z /= l;
  }
}

/**
 * Whether solid `i` is the round dome it stands on (`standing`), which its body and feet can't go into: a
 * round dome whose flanks are steeper the lower they are (power 1 or less) is no steeper up it than where
 * it stands, and it can stand there.
 */
function rounded(world: World, i: number, standing: number) {
  if (i !== standing) return false;
  const { top, footprint } = world.solids[i];
  return footprint.kind === "circle" && top.kind === "dome" && top.power <= 1;
}

const levelUp: Vec3 = { x: 0, y: 1, z: 0 };
const speck = createGrainPoint();
const scratchA: Vec3 = { x: 0, y: 0, z: 0 };

const wrap = (a: number) => Math.atan2(Math.sin(a), Math.cos(a));

function copySurface(from: Surface, to: Surface) {
  to.y = from.y;
  to.solid = from.solid;
  to.onTable = from.onTable;
  to.normal.x = from.normal.x;
  to.normal.y = from.normal.y;
  to.normal.z = from.normal.z;
  to.underside = from.underside;
}
