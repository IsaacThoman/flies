// What a player may do at a table. Each device is the authority on its own
// fly, and nothing can stop a device faking it; what the room can do is keep
// the fake within what a fly could do, so that it can't spoil the others'
// screens or their food. Where a fly is said to be, it can be only where a
// fly could stand or fly, and it gets there no faster than a fly: a move
// further than that is cut short (the fly is shown as far along as it could
// have come), never taken on trust. Everything else a player does with its
// hands is counted against a rate.

import { createSurface } from "@fly/world";
import type { World } from "@fly/world";
import { AIRBORNE, MAX_FLIES } from "./protocol.ts";
import type { FlyState, Spot } from "./protocol.ts";

/** A fly on its feet moves no faster than this, mm/s (it walks at 5 to 16), and in the air no faster than MAX_FLIGHT (a take-off is about 700). */
export const MAX_WALK = 60;
export const MAX_FLIGHT = 1500;
/** Seconds of travel a fly may save up, for states that arrive unevenly. */
const LEASH_STORE = 1;
/** Each state may be this much further than its allowance, mm: rounding on the wire, and a push from another fly. */
const LEASH_SLACK = 0.5;
/** A state's time may be at most this far ahead of the room's, ms. */
export const AHEAD = 500;
/** Coming back after a moment away (a reconnection, a restarted room), a fly may be as far from where the room last had it as it could have walked meanwhile, at this pace (mm/s), up to this long (s). */
const RETURN_PACE = 20;
const RETURN_SECONDS = 10;
/** A fly may be this far past the floor's edge in the air, and this far above the place's ceiling, mm. */
export const AIR_BEYOND = 400;
const AIR_ABOVE = 100;
/** A fly may be this far into what it stands on, mm (rounding on the wire, a step), and this far off it on its feet. */
const SUNK = 1.5;
const OFF = 3;
/** The air a fly needs over where it is set down, mm: its height, with room to spare. */
const CLEAR = 2;

/**
 * Whether a fly could be here at all: over the floor (or in the air not far
 * past it), never inside anything, on its feet only on something: whichever
 * surface is under it, the floor beneath a table or the table.
 */
export function couldBe(world: World, x: number, y: number, z: number, airborne: boolean): boolean {
  if (!Number.isFinite(x + y + z)) return false;
  if (y > world.place.ceiling + AIR_ABOVE) return false;
  const over = world.onTable(x, z);
  if (!over) return airborne && world.beyond(x, z, inward) < AIR_BEYOND;
  if (y < -SUNK || world.solidAt(x, y + SUNK, z) >= 0) return false;
  return airborne || Math.abs(y - world.heightAt(x, z, y + OFF)) <= OFF;
}

const inward = { x: 0, y: 0, z: 0 };

/** What the leash did with a state. */
export type Admitted = "taken" | "shortened" | "held" | "refused";

/**
 * A fly on its leash, as the room has it: where it last was, and how much
 * travel it has saved up. Each state from its device is taken as it is, cut
 * short to what the fly could have travelled, held where it was (when the
 * way there isn't somewhere a fly could be), or refused (from the future,
 * or older than the last).
 */
export class Leash {
  /** Travel saved up, mm. */
  #budget = 0;
  #airborne = false;

  /** The fly is set down here (joining, carried somewhere else, coming back): its allowance starts afresh. */
  reset(airborne = false) {
    this.#budget = 0;
    this.#airborne = airborne;
  }

  /**
   * Admits `next` after `last` (the fly as the room has it; changed in place
   * when the state is taken), at room time `now` (ms). `world` is where it is.
   */
  admit(world: World, last: FlyState, next: FlyState, now: number): Admitted {
    if (next.t > now + AHEAD || next.t <= last.t) return "refused";
    const airborne = !!((next.flags | last.flags) & AIRBORNE);
    const speed = airborne || this.#airborne ? MAX_FLIGHT : MAX_WALK;
    this.#airborne = !!(next.flags & AIRBORNE);
    const dt = (next.t - last.t) / 1000;
    this.#budget = Math.min(speed * LEASH_STORE, this.#budget + speed * dt);
    const dx = next.x - last.x;
    const dy = next.y - last.y;
    const dz = next.z - last.z;
    const moved = Math.hypot(dx, dy, dz);
    const allowed = this.#budget + LEASH_SLACK;
    const flying = !!(next.flags & AIRBORNE);
    let x = next.x;
    let y = next.y;
    let z = next.z;
    let result: Admitted = couldBe(world, x, y, z, flying) ? "taken" : "held";
    if (result === "taken" && moved > allowed) {
      const k = allowed / moved;
      x = last.x + dx * k;
      z = last.z + dz * k;
      // On its feet it stands on whatever is there, at the height it has come to.
      y = flying ? last.y + dy * k : world.heightAt(x, z, last.y + dy * k + OFF);
      result = "shortened";
    }
    if (result === "held" || !couldBe(world, x, y, z, flying)) {
      x = last.x;
      y = last.y;
      z = last.z;
      result = "held";
    }
    this.#budget = Math.max(0, this.#budget - Math.hypot(x - last.x, y - last.y, z - last.z));
    const id = last.id;
    copyInto(next, last);
    last.id = id;
    last.x = x;
    last.y = y;
    last.z = z;
    return result;
  }
}

function copyInto(from: FlyState, to: FlyState) {
  to.flags = from.flags;
  to.epoch = from.epoch;
  to.seq = from.seq;
  to.t = from.t;
  to.yaw = from.yaw;
  to.upX = from.upX;
  to.upZ = from.upZ;
  to.vx = from.vx;
  to.vy = from.vy;
  to.vz = from.vz;
  Object.assign(to.pose, from.pose);
  Object.assign(to.hand, from.hand);
}

function landingHeight(world: World, x: number, z: number, below?: number): number | null {
  const standing = world.surface(x, z, surface, below);
  return standing.onTable && standing.underside >= standing.y + CLEAR ? standing.y : null;
}

/** Where a fly can land at its last reported position, if there is room. */
export function restingHeight(world: World, x: number, y: number, z: number) {
  // Rounding all three coordinates on the wire can put feet just below a slope.
  return landingHeight(world, x, z, y + LEASH_SLACK);
}

/**
 * Whether a fly coming back after `seconds` away may be at `at`, having
 * been last at (x, y, z): somewhere it could stand, within a walk of there
 * (not the table over the floor it was on).
 */
export function mayReturnTo(world: World, at: Spot, x: number, y: number, z: number, seconds: number): boolean {
  const [ax, az, yaw, ay] = at;
  if (!Number.isFinite(ax + az + yaw) || (ay !== undefined && !Number.isFinite(ay))) return false;
  const height = landingHeight(world, ax, az, ay);
  return height !== null && Math.hypot(ax - x, height - y, az - z) <= RETURN_PACE * Math.min(RETURN_SECONDS, Math.max(0, seconds)) + 3;
}

/** How far apart flies are set down round the place's start, mm: two body lengths, so they find each other. */
const SPREAD = 5;
/** How many points on the spiral a fly tries before it is set down on the start itself. */
const TRIES = 12;
/** How far below the start a fly may be set down when there is no room at its height, mm: a hop off a stone, not the floor under a table. */
const DROP = 50;
/** The steepest a fly is set down on (the cosine of its slope). */
const LEVEL = 0.95;

/**
 * Where player `id`'s fly is set down in a place: the first on the place's
 * start, the others round it facing it, each on somewhere level at the
 * start's height (on the start's table, not the floor under it) with air
 * over it; once there is no room at that height, on something level a hop
 * below it (DROP). The same on every device and in the room.
 *
 * They are set down on a sunflower's spiral, point n at SPREAD × √n out and n
 * golden angles round, which keeps any number of them about SPREAD apart.
 * One whose point isn't level tries further out on the spiral, at points no
 * other id has (n + MAX_FLIES, n + 2 × MAX_FLIES, …), so it never lands on another.
 */
export function spawnSpot(world: World, id: number): Spot {
  const start = world.place.start;
  const y = world.heightAt(start.x, start.z, start.y);
  if (id <= 1) return [start.x, start.z, start.yaw, y];
  const level = (x: number, z: number, drop: number) => {
    if (!world.onTable(x, z)) return false;
    const s = world.surface(x, z, surface, y + 0.5);
    return s.normal.y >= LEVEL && s.y > y - drop - 0.5 && s.y < y + 0.5 && s.underside >= s.y + CLEAR;
  };
  for (const drop of [0, DROP]) {
    for (let n = id - 1; n < id - 1 + TRIES * MAX_FLIES; n += MAX_FLIES) {
      const a = n * 2.39996;
      const r = SPREAD * Math.sqrt(n);
      const x = start.x + Math.cos(a) * r;
      const z = start.z + Math.sin(a) * r;
      if (level(x, z, drop)) return [x, z, Math.atan2(start.x - x, start.z - z), surface.y];
    }
  }
  return [start.x, start.z, start.yaw, y];
}

const surface = createSurface();

/** A rate a player may do something at: so many a minute, with a few at once. */
export class Rate {
  readonly #perMinute: number;
  readonly #burst: number;
  #tokens: number;
  #at = -Infinity;

  constructor(perMinute: number, burst: number) {
    this.#perMinute = perMinute;
    this.#burst = burst;
    this.#tokens = burst;
  }

  /** Whether it may be done now (ms): if so, it is counted. */
  take(now: number): boolean {
    if (this.#at > -Infinity) this.#tokens = Math.min(this.#burst, this.#tokens + ((now - this.#at) / 60_000) * this.#perMinute);
    this.#at = now;
    if (this.#tokens < 1) return false;
    this.#tokens -= 1;
    return true;
  }
}

/**
 * Per player: balls thrown, food dropped, food the place put out reported, bubbles burst, (the starter) changes to the table, and changes
 * to how many flies it brings; and messages of any kind. A device's fly count has its own allowance, so a starter busy with the light
 * and the weather never has a recount dropped.
 */
export const LIMITS = {
  throws: [12, 3],
  drops: [30, 6],
  found: [10, 4],
  pops: [120, 10],
  changes: [30, 6],
  recounts: [20, 6],
  messages: [60 * 60, 120],
} as const satisfies Record<string, readonly [perMinute: number, burst: number]>;

/**
 * What each address may do with rooms, as [per minute, at once] where it is
 * a rate: connections open at once (enough for a house, a school or a phone
 * network behind one address, now that every device sits in a room open to
 * everyone unless told not to); connections opened (a device opens one
 * again only after it drops, later each time, so this is many devices'
 * worth; and it keeps guessing tables' codes hopeless); rooms started (an hour's worth: 30);
 * tries at a locked room's password, from one address and at one room, so
 * that guessing one is hopeless (a few dozen tries an hour at most).
 */
export const ROOM_LIMITS = {
  connections: 64,
  opens: [60, 30],
  starts: [0.5, 5],
  knocks: [3, 5],
  knocksAtRoom: [6, 10],
} as const;

/** A room's name: up to this many characters, after it is tidied (`roomName`). */
export const ROOM_NAME_MAX = 24;
/** A room's password: up to this many characters, none of them a control character. */
export const PASSWORD_MAX = 64;
/** At most this many rooms in the list a device browses: the fullest. */
export const LISTED_MAX = 50;

/**
 * Anything that isn't a letter, a mark on one, a digit, a space or a little
 * common punctuation: what a room's name may not hold. A name is shown to
 * strangers, so it is plain words: no control or invisible characters (which
 * could reorder the text around it, or hide in it), and no symbols or emoji.
 */
const NOT_IN_A_NAME = /[^\p{L}\p{M}\p{N} '’!?.,&:#()+\-_]/u;

/**
 * Letters that draw nothing (the Hangul fillers are letters; so are other
 * default-ignorable characters): a name of them would look empty, or hide
 * in another.
 */
const DRAWS_NOTHING = /\p{Default_Ignorable_Code_Point}/u;
/** More marks on one letter than any script's writing stacks: piled up, they spill over the rows above and below. */
const STACKED = /\p{M}{4}/u;

/**
 * A room's name as it is kept and shown: spaces of any kind made one,
 * trimmed, at most ROOM_NAME_MAX characters. Null if nothing is left or it
 * holds a character a name may not, a letter that draws nothing, or more
 * than three marks on a letter.
 */
export function roomName(raw: unknown): string | null {
  if (typeof raw !== "string" || raw.length > ROOM_NAME_MAX * 4) return null;
  const name = raw.normalize("NFC").replace(/\s+/gu, " ").trim();
  if (!name || [...name].length > ROOM_NAME_MAX || NOT_IN_A_NAME.test(name) || DRAWS_NOTHING.test(name) || STACKED.test(name)) return null;
  return name;
}

/** Whether a password can be one: not empty, not too long, and nothing a keyboard doesn't type. */
export const isPassword = (raw: unknown): raw is string => typeof raw === "string" && raw.length > 0 && [...raw].length <= PASSWORD_MAX && !/\p{C}/u.test(raw);
