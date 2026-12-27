// The last twelve seconds of the followed fly's nervous system: each region's firing rate as the
// nervous-system display gets it, the rate of each group of neurons a command
// is read from, the commands, every sense as the body sent it, and what the
// body did with the commands. A tool being used is recorded separately from
// what the fly felt. A missed stroke still belongs on the player's timeline.
//
// One ring of floats, allocated once. A frame between samples keeps each value's peak, so that a
// burst shorter than a sample (the giant fiber's) is not missed.

import { REGIONS } from "@fly/brain";
import type { BrainSenses, BrainState } from "@fly/brain";
import type { Intent } from "@fly/body";
import { AIR_TURN_RATE, POSE_FLOOR, STANDING_TURN, TURN_RATE } from "@fly/body";
import { SOMA_GROUPS } from "@fly/fly";
import { COMMAND_ORDER } from "@fly/contracts";
import { ACTIONS, SENSES, SenseGate, meanLight, smellOf } from "./signals.ts";
import type { TraceTool } from "./signals.ts";

/** Samples a second of fly time, and how many seconds are kept. */
export const SAMPLE_HZ = 30;
export const KEPT_SECONDS = 12;
export const CAPACITY = SAMPLE_HZ * KEPT_SECONDS;

export { ACTIONS };
export type { Action } from "./signals.ts";
export const FLIGHT = 1 << ACTIONS.indexOf("flight");

/** A tie doesn't require any assistance from the reflex. */
export function isReflexFlight(reflex: number, wingDrive: number): boolean {
  return reflex > wingDrive;
}

/** Smoothed steering past this share of full is a turn, as walking starts past WALK_ON. */
export const TURN_ON = 0.3;
/** Grooming shows in the pose above this (life.ts calls it grooming from here). */
export const GROOM_ON = 0.05;

const tail = REGIONS.length + SOMA_GROUPS.length + COMMAND_ORDER.length + SENSES.length;
/** Where each kind of number is in a sample. */
export const AT = {
  regions: 0,
  rates: REGIONS.length,
  commands: REGIONS.length + SOMA_GROUPS.length,
  senses: REGIONS.length + SOMA_GROUPS.length + COMMAND_ORDER.length,
  face: tail,
  back: tail + 1,
  actions: tail + 2,
  /** The two operands of Behavior's max(), sampled together. */
  reflex: tail + 3,
  wingDrive: tail + 4,
  /** The blue lane. Positive values are tools, negative values are senses. */
  input: tail + 5,
} as const;
export const STRIDE = AT.input + 1;

/** What the recorder reads from the followed fly once a frame. */
export type Recorded = {
  /** Each region's smoothed rate, in REGIONS order (BrainDriver.regionRates). */
  regionRates: Float32Array;
  state: BrainState | null;
  sensed: BrainSenses;
  intent: Intent;
  onFeet: boolean;
  /** It took off this frame (FlyBody.events.jumped). */
  jumped: boolean;
};

/** The actions the body is doing now, one bit each in ACTIONS order. */
export function actionsOf(intent: Intent, onFeet: boolean, jumped: boolean): number {
  let bits = 0;
  if (jumped) bits |= 1 << 0;
  // A grooming bout can be waiting in the air. It only shows once the fly lands.
  if (onFeet) {
    if (intent.feeding) bits |= 1 << 1;
    if (intent.backing) bits |= 1 << 2;
    if (intent.groom > GROOM_ON) bits |= 1 << 3;
    if (intent.singing) bits |= 1 << 4;
    if (intent.walking && !intent.backing) bits |= 1 << 7;
  } else if (intent.wings > POSE_FLOOR) bits |= FLIGHT;
  // The body's smoothed steering, back from the yaw rate it asked for: positive turns it toward its left.
  const steer = onFeet ? intent.yawRate / (TURN_RATE * (intent.walking || intent.backing ? 1 : STANDING_TURN)) : intent.airYawRate / AIR_TURN_RATE;
  if (steer >= TURN_ON) bits |= 1 << 5;
  if (steer <= -TURN_ON) bits |= 1 << 6;
  return bits;
}

const LIGHT = SENSES.findIndex(([key]) => key === "light");
const TURN = AT.commands + COMMAND_ORDER.indexOf("turn");
const LEAN = AT.commands + COMMAND_ORDER.indexOf("lean");
const RATE_NAMES = SOMA_GROUPS.map((g) => g.rate);

/** The senses and commands in the order readNow reads them, which must be SENSES' and COMMAND_ORDER's (a test holds it). */
export const READ_SENSES = ["loomLeft", "loomRight", "touch", "bumpLeft", "bumpRight", "wind", "sweet", "bitter", "water", "smell", "grounded", "maleTaste", "wingbeat", "legs", "light", "hunger", "thirst"] as const;
export const READ_COMMANDS = ["walk", "turn", "back", "escape", "wings", "groom", "feed", "sing", "lean"] as const;

/**
 * This frame's rates, commands and senses into `out` at their places in a
 * sample (light left at 0: it is read only when a sample is written). The
 * commands and senses are read by name: in V8 a read of a fraction by a
 * computed name boxes it, a small allocation every frame. The rates, whose
 * names have spaces, are a dictionary, whose numbers are boxed already.
 */
function readNow(state: BrainState, s: BrainSenses, out: Float32Array) {
  const rates = state.stats.rates;
  // A missing readout is distinct from a neuron that never fired.
  for (let g = 0; g < RATE_NAMES.length; g++) {
    const value = rates[RATE_NAMES[g]];
    out[AT.rates + g] = value >= 0 && Number.isFinite(value) ? value : -1;
  }
  const c = state.command, k = AT.commands;
  out[k] = c.walk;
  out[k + 1] = c.turn;
  out[k + 2] = c.back;
  out[k + 3] = c.escape;
  out[k + 4] = c.wings;
  out[k + 5] = c.groom;
  out[k + 6] = c.feed;
  out[k + 7] = c.sing;
  out[k + 8] = c.lean;
  const n = AT.senses;
  out[n] = s.loomLeft;
  out[n + 1] = s.loomRight;
  // A real contact arrives on one or more of the twelve regions. Whole-body
  // touch is normally zero. Named reads also keep V8 from boxing each value.
  const face = Math.max(s.touchEyeLeft ?? 0, s.touchEyeRight ?? 0, s.touchFrontLeft ?? 0, s.touchFrontRight ?? 0, s.touchMouthpartsLeft ?? 0, s.touchMouthpartsRight ?? 0);
  const back = Math.max(s.touchNotum ?? 0, s.touchAbdomen ?? 0);
  out[AT.face] = face;
  out[AT.back] = back;
  out[n + 2] = Math.max(s.touch, face, back, s.touchWings ?? 0, s.touchLegs ?? 0, s.touchOcciputLeft ?? 0, s.touchOcciputRight ?? 0);
  out[n + 3] = s.bumpLeft;
  out[n + 4] = s.bumpRight;
  out[n + 5] = s.wind;
  out[n + 6] = s.sweet;
  out[n + 7] = s.bitter;
  out[n + 8] = s.water;
  out[n + 9] = smellOf(s);
  out[n + 10] = s.grounded ? 1 : 0;
  out[n + 11] = s.maleTaste;
  out[n + 12] = s.wingbeat;
  out[n + 13] = Math.max(s.legsLeft ?? 0, s.legsRight ?? 0);
  out[n + 14] = 0;
  out[n + 15] = s.hunger ?? 1;
  out[n + 16] = s.thirst ?? 1;
}

/** Seconds kept in order, oldest first: what the recorder had when it was asked. */
export class Clip {
  readonly data = new Float32Array(CAPACITY * STRIDE);
  /** Samples in it. */
  length = 0;

  /** The `field`th number of sample `i`. */
  at(i: number, field: number): number {
    return this.data[i * STRIDE + field];
  }

  /** Whether the body was doing `action` at sample `i`. */
  doing(i: number, action: number): boolean {
    return ((this.data[i * STRIDE + AT.actions] >> action) & 1) === 1;
  }
}

export class Recorder {
  readonly #ring = new Float32Array(CAPACITY * STRIDE);
  readonly #sense = new SenseGate();
  #written = 0;
  #since = 0;
  /** Each value's peak since the last sample (the steering's by size, keeping its sign), and the actions seen. */
  readonly #peak = new Float32Array(STRIDE);
  readonly #now = new Float32Array(STRIDE);
  #fresh = true;
  #actions = 0;
  #tool: TraceTool = 0;

  get length() {
    return Math.min(this.#written, CAPACITY);
  }

  /** Monotonic even as the ring wraps. Live readers only visit new samples. */
  get written() { return this.#written; }
  get time() { return this.#written / SAMPLE_HZ + this.#since; }
  /** Lets a press show up on the next drawn frame, even between samples. */
  get pendingTool() { return this.#tool; }
  get bytes() { return this.#ring.byteLength + this.#now.byteLength + this.#peak.byteLength + this.#sense.bytes; }

  sampleAt(index: number, field: number): number {
    if (index < 0 || index < this.#written - CAPACITY || index >= this.#written) return 0;
    return this.#ring[(index % CAPACITY) * STRIDE + field];
  }

  /** LiveEvents already limits its reads to samples still in the ring.
   * Returning each fractional contact and wing drive through sampleAt can
   * make V8 box them. Read them together and compare the stored floats here. */
  readEvent(index: number, out: { input: number; actions: number; face: number; back: number; reflex: boolean }) {
    const ring = this.#ring, o = (index % CAPACITY) * STRIDE;
    out.input = ring[o + AT.input];
    out.actions = ring[o + AT.actions];
    out.face = ring[o + AT.face];
    out.back = ring[o + AT.back];
    out.reflex = isReflexFlight(ring[o + AT.reflex], ring[o + AT.wingDrive]);
  }

  /** Once a frame, after the fly's life step: `dt` seconds of fly time. Allocates nothing. */
  record(dt: number, r: Recorded, tool: TraceTool = 0) {
    const state = r.state;
    // Before the brain's first answer there is nothing it did to look back on.
    if (!state || !(dt > 0) || !Number.isFinite(dt)) return;
    const now = this.#now;
    readNow(state, r.sensed, now);
    const peak = this.#peak;
    const fresh = this.#fresh;
    for (let i = AT.rates; i < AT.actions; i++) {
      const v = now[i];
      if (fresh || (i === TURN || i === LEAN ? Math.abs(v) > Math.abs(peak[i]) : v > peak[i])) peak[i] = v;
    }
    const doing = actionsOf(r.intent, r.onFeet, false);
    // If the fly lands halfway through the sample, the flight bit survives.
    // Keep both operands from the last airborne frame with it.
    if (!(this.#actions & FLIGHT) || doing & FLIGHT) {
      peak[AT.reflex] = r.intent.reflex;
      peak[AT.wingDrive] = r.intent.wingDrive;
    }
    this.#actions |= doing | (r.jumped ? 1 : 0);
    if (tool) this.#tool = tool;
    this.#fresh = false;
    this.#since += dt;
    const step = 1 / SAMPLE_HZ;
    // A long frame (a hitch) holds its values over the samples it spans; a take-off is in the first of them only.
    if (this.#since < step) return;
    this.#since -= step;
    this.#write(r, peak, this.#actions, this.#tool);
    while (this.#since >= step) {
      this.#since -= step;
      now[AT.reflex] = r.intent.reflex;
      now[AT.wingDrive] = r.intent.wingDrive;
      this.#write(r, now, doing, tool);
    }
    this.#fresh = true;
    this.#actions = 0;
    this.#tool = 0;
  }

  #write(r: Recorded, values: Float32Array, actions: number, tool: TraceTool) {
    const ring = this.#ring;
    const o = (this.#written % CAPACITY) * STRIDE;
    const regions = r.regionRates;
    for (let i = 0; i < REGIONS.length; i++) ring[o + AT.regions + i] = regions[i] ?? 0;
    for (let i = AT.rates; i < AT.actions; i++) ring[o + i] = values[i];
    ring[o + AT.senses + LIGHT] = meanLight(r.sensed.light);
    ring[o + AT.actions] = actions;
    ring[o + AT.reflex] = values[AT.reflex];
    ring[o + AT.wingDrive] = values[AT.wingDrive];
    const sense = this.#sense.update(values, AT.senses);
    ring[o + AT.input] = tool || sense;
    this.#written++;
  }

  /** Copies what is kept into `clip`, oldest first. */
  copyTo(clip: Clip) {
    const n = this.length;
    const first = (this.#written - n) % CAPACITY;
    const tail = Math.min(n, CAPACITY - first);
    clip.data.set(this.#ring.subarray(first * STRIDE, (first + tail) * STRIDE), 0);
    if (tail < n) clip.data.set(this.#ring.subarray(0, (n - tail) * STRIDE), tail * STRIDE);
    clip.length = n;
  }
}
