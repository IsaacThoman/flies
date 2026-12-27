// The fly's skeleton: from a FlyPose and the time step, the frame of every
// rigid piece of exoskeleton, written straight into the arrays the vertex
// shaders read. There are no Object3Ds per joint and nothing is allocated
// here after construction: each frame is a few hundred multiplies and some
// trigonometry, which matters on a JavaScript engine with no JIT.
//
// The small movements at rest and the way the cuticle yields to air and
// touch are animation stand-ins. They never change the brain's commands,
// the fly's travel or the points where its body samples the world.

import { copy, identity, multiply, rotateX, rotateY, rotateZ, scale, setFrame, transformPoint, translate } from "./affine.ts";
import {
  ABDOMEN, ABDOMINAL_SEGMENTS, ANTENNA, BODY_JOINTS, EYE, FOOT_CLEARANCE, HEAD, J, LEG_COUNT, LEG_SEGMENTS, LEGS, PIVOT, PROBOSCIS, THORAX,
  WING, WING_COPIES, WING_JOINTS, legPair, legSide,
} from "./anatomy.ts";
import type { Vec3 } from "./anatomy.ts";
import type { FlyAnchor, FlyPose } from "@fly/contracts";
import { Gait } from "./gait.ts";
import { solveLeg } from "./leg.ts";
import type { LegInput } from "./leg.ts";

const EYE_C = Math.cos(EYE.yaw), EYE_S = Math.sin(EYE.yaw);
const EYE_SWEEP_R = 0.65, EYE_SWEEP_X = Math.sqrt(1 - EYE_SWEEP_R * EYE_SWEEP_R);
const TAU = Math.PI * 2;
/** The ripples at the mouth follow the same clock as the spreading lobes. */
export const LABELLAR_HZ = 5.3;
const WIPE_DURATION = 0.62;
const RIGHT_DELAY = 0.14;
const smooth = (e0: number, e1: number, x: number) => {
  const t = Math.min(1, Math.max(0, (x - e0) / (e1 - e0)));
  return t * t * (3 - 2 * t);
};
const finite = (x: number) => (Number.isFinite(x) ? x : 0);
/** The fraction of the way a first-order lag with time constant `tau` closes in `dt`. */
const lag = (dt: number, tau: number) => 1 - Math.exp(-dt / tau);
/**
 * A singing wing: held out nearly square to the body (its stroke angle, 0
 * being straight out to the side; 70 to 90 degrees from the body axis in
 * courting males), level, and vibrated through a small arc far too fast to
 * see as strokes (the song's 150 to 250 Hz), so it shows as a haze.
 */
// Bennet-Clark & Ewing 1968 doi:10.1242/jeb.49.1.117: unilateral song.
const SONG_ANGLE = 0.08;
const SONG_ARC = 0.18;
const SONG_LIFT = 0.04;
/** Moves `x` toward `target` by at most `rate` per second: limbs take a moment to get anywhere. */
const toward = (x: number, target: number, rate: number, dt: number) => (target > x ? Math.min(target, x + rate * dt) : Math.max(target, x - rate * dt));
/** Smoothstep on 0..1: eases a linear blend in and out. */
const ease = (x: number) => x * x * (3 - 2 * x);
const clamp01 = (x: number) => Math.min(1, Math.max(0, finite(x)));
const signed = (x: number) => Math.max(-1, Math.min(1, finite(x)));
// End the lag once the last fraction is invisible so a released load costs nothing.
const yieldToward = (x: number, target: number, k: number) => Math.abs(x - target) < 0.0001 ? target : x + k * (target - x);

/**
 * How much a full crop swells the abdomen: wider and deeper by this fraction,
 * longer by `long`. The crop lies in the front of the abdomen and a fly's
 * abdomen visibly distends after a big meal; these are round numbers chosen
 * to be seen, not measured.
 */
const SWELL = { wide: 0.12, long: 0.05 };

/** Flight posture of the claws, tarsi and knees, thorax-relative, left side: front legs folded under the head, the others trailing. */
const TUCK: readonly { foot: Vec3; distal: Vec3; basal: Vec3; knee: Vec3 }[] = [
  { foot: [0.09, -0.3, 0.2], distal: [0.05, -0.35, -0.93], basal: [0.1, -0.9, -0.4], knee: [0.4, 0.3, 1] },
  { foot: [0.13, -0.27, -0.1], distal: [0.12, -0.45, -0.88], basal: [0.3, -0.8, -0.5], knee: [0.8, 0.5, 0] },
  { foot: [0.1, -0.22, -0.46], distal: [0.05, -0.3, -0.95], basal: [0.2, -0.6, -0.77], knee: [0.7, 0.6, -0.2] },
];

const ANCHOR_JOINT: Record<FlyAnchor, number> = { mouth: J.labellum, head: J.head, leftEye: J.head, rightEye: J.head, back: J.thorax };

export class FlyRig {
  /** Body joint frames, 12 floats each: the body mesh's uniform. */
  readonly joints = new Float32Array(BODY_JOINTS * 12);
  /** One frame per wing copy (left copies, then right), and each copy's opacity. */
  readonly wings = new Float32Array(WING_JOINTS * 12);
  readonly wingAlpha = new Float32Array(WING_JOINTS);
  /** Opacity of the blur between the copies. */
  wingHaze = 0;
  readonly gait: Gait;
  /** Each leg's rest foot position this frame, on the ground. */
  readonly home = new Float64Array(LEG_COUNT * 3);
  /** How far each claw is from where the rig wanted it, after solving. */
  readonly footError = new Float64Array(LEG_COUNT);
  time = 0;

  private crouch = 0;
  private sleep = 0;
  private feed = 0;
  private groom = 0;
  private beat = 0;
  private open = 0;
  private flight = 0;
  private tuck = 0;
  private groomBlend = 0;
  private airTime = 0;
  private airborne = false;
  private pitch = 0;
  private roll = 0;
  private dip = 0;
  private dipVelocity = 0;
  private landingTime = 1;
  private momentum = 0;
  private rightOpen = 0;
  private speed = 0;
  private travelSpeed = 0;
  private travelTurn = 0;
  private turn = 0;
  private sing = 0;
  /** The singing wing: 1 the left, -1 the right; it fades out on the side it sang with. */
  private singSide: 1 | -1 = 1;
  private fullness = 0;

  private groomPhase = 0;
  private boutPhase = 0;
  private groomTime = 0;
  private frontOn = 0;
  private rearOn = 0;
  /** The pairs actually cleaning, after feeding, walking and flight have had their say. */
  get groomFront() { return this.frontOn; }
  get groomRear() { return this.rearOn; }
  private readonly seed = new Uint32Array([0x2545f491]);
  private readonly idle = new Float64Array(8); // head yaw, pitch; antenna L yaw, pitch; R yaw, pitch; spare
  private readonly idleTarget = new Float64Array(8);
  private nextHead = 0.5;
  private nextAntenna = 0.3;
  private nextFidget = 3;
  private nextFlick = 6 + 8 * this.random();
  private asleep = false;
  private wakeTime = 1.2;
  private breathPhase = 0;
  private breaths = 2;
  private recovery = 0;
  private windAhead = 0;
  private windLeft = 0;
  private headYaw = 0;
  private headPitch = 0;
  private back = 0;
  private rear = 0;
  private bitterContact = false;
  private bitterPending = 0;
  private wipeTime = WIPE_DURATION;
  private wipe = 0;
  private probeTime = 0;
  private readonly footHeight = new Float64Array(LEG_COUNT);
  private uneven = false;
  private readonly fidget = new Float64Array(LEG_COUNT * 3);
  /** Each knee's bend direction from the last frame. */
  private readonly bends = new Float64Array(LEG_COUNT * 3);

  private readonly hipLocal = new Float64Array(LEG_COUNT * 3);
  private readonly coxaLocal = new Float64Array(LEG_COUNT * 3);
  private readonly restHome = new Float64Array(LEG_COUNT * 3);
  private readonly scratch = new Float64Array(24);
  private readonly frame = new Float64Array(24);
  private readonly leg: LegInput = {
    hip: new Float64Array(3), coxaRest: new Float64Array(3), foot: new Float64Array(3),
    distal: new Float64Array(3), basal: new Float64Array(3), pole: new Float64Array(3),
  };

  constructor() {
    for (let leg = 0; leg < LEG_COUNT; leg++) {
      const spec = LEGS[legPair(leg)], side = legSide(leg), i = leg * 3;
      this.hipLocal[i] = spec.hip[0] * side - PIVOT.thorax[0];
      this.hipLocal[i + 1] = spec.hip[1] - PIVOT.thorax[1];
      this.hipLocal[i + 2] = spec.hip[2] - PIVOT.thorax[2];
      const l = Math.hypot(...spec.coxaDir);
      this.coxaLocal[i] = (spec.coxaDir[0] * side) / l;
      this.coxaLocal[i + 1] = spec.coxaDir[1] / l;
      this.coxaLocal[i + 2] = spec.coxaDir[2] / l;
      this.restHome[i] = spec.foot[0] * side;
      this.restHome[i + 1] = 0;
      this.restHome[i + 2] = spec.foot[2];
    }
    this.home.set(this.restHome);
    this.gait = new Gait(this.home);
    this.update({ speed: 0, turn: 0, airborne: false, wings: 0, groom: 0, feed: 0, crouch: 0, pitch: 0, roll: 0, sing: 0 }, 0);
  }

  update(pose: FlyPose, dt: number): void {
    dt = Math.min(0.1, Math.max(0, finite(dt)));
    this.time += dt;
    const t = this.time;

    const speed = Math.max(-20, Math.min(20, finite(pose.speed)));
    const turn = Math.max(-30, Math.min(30, finite(pose.turn)));
    // Ground compensation follows measured body travel exactly. Only the
    // posture is filtered; delaying foot transport makes planted feet slide.
    this.travelSpeed = speed;
    this.travelTurn = turn;
    this.speed += (speed - this.speed) * lag(dt, 0.08);
    this.turn += (turn - this.turn) * lag(dt, 0.045);
    this.crouch += (clamp01(pose.crouch) - this.crouch) * lag(dt, 0.07);
    // It settles into sleep over a few seconds and is up at once when it wakes.
    const sleep = clamp01(pose.sleep ?? 0);
    this.sleep += (sleep - this.sleep) * lag(dt, sleep > this.sleep ? 2.5 : 0.15);
    const airborne = pose.airborne === true;
    // Match the body's standing thresholds (0.2 mm/s on a 2.5 mm fly).
    // Its smoothed yaw command can stay just above zero at rest.
    const standing = !airborne && Math.abs(speed) <= 0.08 && Math.abs(turn) <= 0.2;
    const feed = smooth(0.05, 0.3, clamp01(pose.feed));
    const free = standing && !pose.groom && !pose.wings && !pose.sing && !feed && pose.crouch < 0.02 && sleep <= 0.5;
    if (pose.bitter || this.bitterContact || this.bitterPending || this.wipeTime < WIPE_DURATION || this.wipe) {
      this.updateWipe(pose, free, feed, dt);
    }
    this.feed += (feed - this.feed) * lag(dt, this.wipeTime < WIPE_DURATION ? 0.055 : 0.16);
    this.groom += (clamp01(pose.groom) - this.groom) * lag(dt, 0.12);
    this.beat += (clamp01(pose.wings) - this.beat) * lag(dt, 0.05);
    if (airborne) {
      // The body has already stopped on the touchdown frame. Keep the
      // previous approach speed here so foot transport stays exact.
      this.momentum = clamp01((pose.flightSpeed ?? 0) / 300);
      this.landingTime = 1;
    } else if (this.airborne) {
      this.landingTime = 0;
      this.dipVelocity -= 0.6 * this.flight;
    }
    if (this.landingTime < 1) this.landingTime += dt;
    const wantOpen = airborne || pose.wings > 0 ? 1 : 0;
    const fold = lag(dt, wantOpen > this.open ? 0.045 : 0.12);
    this.open += (wantOpen - this.open) * fold;
    if (wantOpen || this.landingTime > RIGHT_DELAY) this.rightOpen += (wantOpen - this.rightOpen) * fold;
    this.flight += ((airborne ? 1 : 0) - this.flight) * lag(dt, airborne ? 0.06 : 0.12);
    this.pitch += (Math.max(-1.6, Math.min(1.6, finite(pose.pitch))) - this.pitch) * lag(dt, 0.06);
    this.roll += (Math.max(-1.6, Math.min(1.6, finite(pose.roll))) - this.roll) * lag(dt, 0.06);
    const sing = Math.max(-1, Math.min(1, finite(pose.sing)));
    const requestedSide = sing > 0 ? 1 : -1;
    if (sing !== 0 && this.sing < 0.005) this.singSide = requestedSide;
    const songTarget = requestedSide === this.singSide ? Math.abs(sing) : 0;
    this.sing += (songTarget * (airborne ? 0 : 1) - this.sing) * lag(dt, 0.14);
    // The crop fills over a meal and empties over minutes: a slow lag only keeps a jump from showing.
    this.fullness += (clamp01(pose.fullness ?? 0) - this.fullness) * lag(dt, 0.5);

    // Take-off: the legs stay extended against the ground for a moment as the
    // body leaves it, then fold. Landing: they reach back out to their homes.
    if (airborne && !this.airborne) this.airTime = 0;
    this.airborne = airborne;
    if (airborne) this.airTime += dt;
    const tuckTarget = airborne ? smooth(0.05, 0.22, this.airTime) * (1 - clamp01(pose.landing ?? 0)) : 0;
    // A fast approach leaves less time to finish extending the legs.
    this.tuck = toward(this.tuck, tuckTarget, airborne ? 6 : 5 + 2 * this.momentum, dt);
    const push = airborne ? 1 - smooth(0.0, 0.12, this.airTime) : 0;
    // Keep the landing spring stable even when a frame takes 100 ms.
    if (this.dipVelocity || this.dip) {
      const steps = Math.max(1, Math.ceil(dt * 60)), h = dt / steps;
      for (let i = 0; i < steps; i++) {
        this.dipVelocity += (-180 * this.dip - 20 * this.dipVelocity) * h;
        this.dip += this.dipVelocity * h;
      }
      if (Math.abs(this.dip) + Math.abs(this.dipVelocity) < 0.00001) this.dip = this.dipVelocity = 0;
      this.dip = Math.max(-0.05, Math.min(0.02, this.dip));
    }

    const ground = 1 - ease(this.tuck);
    const walking = Math.min(1, Math.sqrt(this.speed * this.speed + 0.12 * this.turn * this.turn) * 2);
    const busy = Math.max(walking, this.groom, this.feed, this.crouch, this.flight, this.open, this.sing, this.wipe);
    // The wall pause is a visual cue only. Yield on the command frame,
    // but wait for the legs and mouth to be free before reaching again.
    const probing = pose.probing && free && !sleep && !pose.feed && !this.groomBlend && !this.tuck &&
      !this.wipe && this.wipeTime >= WIPE_DURATION && this.feed < 0.02 && this.sing < 0.02 ? clamp01(pose.probing) : 0;
    const scan = probing ? probing * Math.sin(TAU * 1.8 * t) : 0;
    this.updateIdle(dt, Math.max(busy, this.sleep, probing), pose);

    if (this.asleep && sleep <= 0.5) this.wakeTime = 0;
    this.asleep = sleep > 0.5;
    if (!free) this.wakeTime = 1.2;
    let stretch = 0, perk = 0, rustle = 0, flick = 0;
    if (this.wakeTime < 1.2) {
      const w = this.wakeTime += dt;
      stretch = smooth(0, 0.36, w) * (1 - smooth(0.48, 1.2, w));
      perk = smooth(0, 0.09, w) * (1 - smooth(0.18, 0.52, w));
      if (w > 0.28 && w < 0.68) rustle = Math.sin(Math.PI * (w - 0.28) / 0.4) * (0.65 + 0.35 * Math.sin(TAU * 9 * w));
    } else if (free && busy < 0.02 && this.sleep < 0.02 && !this.bitterContact && !this.back && !this.headPitch &&
        Math.abs(this.windAhead) + Math.abs(this.windLeft) < 0.35) {
      this.nextFlick -= dt;
      if (this.nextFlick < 0) {
        const u = -this.nextFlick;
        flick = u < 0.06 ? smooth(0, 0.06, u) : 1 - smooth(0.06, 0.11, u);
        if (u >= 0.11) this.nextFlick = 6 + 8 * this.random();
      }
    } else if (this.nextFlick < 0) this.nextFlick = 6 + 8 * this.random();

    // Grooming rhythm: sweeps over the eyes alternate with bouts of rubbing the legs together.
    const vigour = this.groom;
    this.groomPhase += dt * (2 + 1.3 * vigour);
    this.boutPhase += dt * 0.32;
    // Seeds et al. 2014 doi:10.7554/eLife.02951: anterior cleaning precedes
    // abdomen and wings, interleaved with leg rubbing. The command has no
    // body-site information: this cycle is animation, not a dust hierarchy.
    if (this.groom < 0.02) this.groomTime = 0;
    else this.groomTime += dt * (1 - walking) * ground;
    // A feeding fly keeps its front legs down: the head is bowed to the food
    // and the proboscis is out, so grooming waits until it has finished.
    // Command strength changes vigour; an active cleaning foot still has
    // to reach the cuticle instead of stopping between it and the ground.
    this.groomBlend = toward(this.groomBlend, smooth(0.02, 0.12, this.groom) * (1 - smooth(0.1, 0.6, this.feed)) * (1 - walking), 4, dt);
    const groomOn = ease(this.groomBlend) * ground;
    let frontOn = 0, rearOn = 0, antenna = 0, wingClean = 0, rearRub = 0, rub = 0, sweep = 0, sweepS = 0, stroke = 0;
    // Inactive cleaning paths need no trigonometry or surface work. This
    // leaves the contact calculation's budget for the pair actually cleaning.
    if (groomOn > 0) {
      const cycle = this.groomTime % 12;
      const rear = smooth(4.7, 5.2, cycle) * (1 - smooth(11.3, 11.8, cycle));
      frontOn = groomOn * (1 - rear); rearOn = groomOn * rear;
      antenna = smooth(2.7, 3.1, cycle) * (1 - smooth(4.2, 4.6, cycle));
      wingClean = smooth(7.1, 7.6, cycle); rearRub = smooth(9.4, 9.8, cycle);
      rub = 1 - smooth(0.5, 0.85, cycle) * (1 - smooth(4.1, 4.6, cycle));
      sweep = 1 - rub; sweepS = this.groomPhase - Math.floor(this.groomPhase);
      stroke = sweepS < 0.62 ? smooth(0, 0.62, sweepS) : 1 - smooth(0.62, 1, sweepS);
    }

    this.frontOn = frontOn;
    this.rearOn = rearOn;

    // Wind acts on the feelers downwind, but the body braces upwind. All
    // the yield happens above the planted claws, even in a strong gust.
    if (this.windAhead || this.windLeft || this.headYaw || this.headPitch || this.back || this.rear ||
        (standing && (pose.windAhead || pose.windLeft || pose.touchHeadYaw || pose.touchHeadPitch || pose.touchBack || pose.touchRear))) {
      this.yieldToLoad(standing, pose, dt);
    }
    const ahead = this.windAhead, left = this.windLeft;
    const wind = ahead || left ? Math.min(1, Math.sqrt(ahead * ahead + left * left)) : 0;
    const flutterLift = wind > 0.35 ? (wind - 0.35) * (0.06 + 0.023 * Math.sin(TAU * 11 * t)) : 0;
    const shudder = wind > 0.75 ? (wind - 0.75) * 0.008 * Math.sin(TAU * 17 * t) : 0;
    const impact = this.landingTime < 0.27 ? this.momentum * smooth(0, 0.06, this.landingTime) * (1 - smooth(0.06, 0.27, this.landingTime)) : 0;
    const gaitPhase = this.gait.phase;
    const bob = walking ? walking * 0.004 * Math.cos(TAU * 2 * gaitPhase) : 0;
    const sway = walking ? walking * 0.025 * Math.sin(TAU * gaitPhase) : 0;
    const breathe = this.breathe(dt, airborne || feed > 0);
    // Asleep it sits lower, body nearer the ground, head a little bowed: drawn to read as rest, its stillness is what is real.
    const height = PIVOT.thorax[1] - 0.075 * this.crouch - 0.04 * this.sleep - 0.075 * this.feed - 0.012 * groomOn
      + bob + this.dip + 0.002 * breathe * (1 - walking) + 0.014 * stretch - 0.018 * wind - 0.021 * this.back + shudder;
    const noseDown = 0.07 * this.feed - 0.045 * groomOn + 0.03 * this.crouch + 0.02 * this.sleep - 0.035 * ahead + 0.055 * impact;
    const jt = this.joints;
    identity(jt, 0);
    // Transfer visible weight toward the supporting pairs as the other pair lifts.
    translate(jt, 0, PIVOT.thorax[0], height, PIVOT.thorax[2] - 0.018 * frontOn + 0.035 * rearOn);
    rotateY(jt, 0, sway * 0.4 + 0.02 * this.turn * walking);
    rotateX(jt, 0, noseDown - this.pitch * this.flight);
    rotateZ(jt, 0, this.roll * this.flight + sway * ground + 0.045 * left);

    // Head: idle glances, leading the turn, bowing to feed and into the grooming sweeps.
    const head = J.head * 12;
    const groomPitch = frontOn * sweep * (0.08 + 0.22 * stroke) * (0.6 + 0.4 * vigour);
    const groomRoll = frontOn > 0 ? frontOn * sweep * 0.14 * Math.sin(TAU * 2 * this.boutPhase) : 0;
    this.child(head, 0, PIVOT.neck, PIVOT.thorax, 1);
    // Partial counter-rotation stands in for gaze stabilization in flight.
    rotateY(jt, head, this.idle[0] + 0.07 * this.turn * walking - 0.085 * this.headYaw + 0.04 * scan);
    rotateX(jt, head, this.idle[1] + 0.26 * this.feed + groomPitch + (0.45 * this.pitch - 0.1) * this.flight
      + 0.06 * this.crouch + 0.1 * this.sleep + 0.045 * this.headPitch + 0.065 * probing);
    rotateZ(jt, head, groomRoll - 0.6 * this.roll * this.flight);

    for (let side = 0; side < 2; side++) {
      const o = (J.antenna + side) * 12, sign = side === 0 ? 1 : -1;
      this.child(o, head, PIVOT.antenna, PIVOT.neck, sign);
      rotateY(jt, o, sign * (this.idle[2 + side * 2] - 0.09 * ahead) + 0.23 * left + 0.28 * scan);
      rotateX(jt, o, this.idle[3 + side * 2] - 0.25 * this.flight + 0.15 * frontOn * rub - 0.17 * ahead - 0.16 * perk - 0.38 * probing);
    }

    this.proboscis(t);

    // Abdomen: breathing, held up in flight, bowed a little when feeding.
    const abd = J.abdomen * 12, tip = J.abdomenTip * 12;
    this.child(abd, 0, PIVOT.abdomen, PIVOT.thorax, 1);
    rotateX(jt, abd, 0.012 * breathe - 0.08 * this.flight + 0.03 * this.feed + 0.04 * this.crouch + 0.05 * this.sleep - 0.055 * this.rear);
    rotateY(jt, abd, -sway * 0.5);
    const swell = this.fullness;
    scale(jt, abd, 1 + SWELL.wide * swell, 1 + SWELL.wide * swell, 1 + SWELL.long * swell);
    this.child(tip, abd, PIVOT.abdomenTip, PIVOT.abdomen, 1);
    rotateX(jt, tip, 0.008 * breathe - 0.05 * this.flight + 0.02 * this.crouch);

    // Halteres beat in antiphase with the wings, far too fast to see: jitter them across their arc.
    const flutter = Math.max(this.beat, this.flight) * this.open;
    for (let side = 0; side < 2; side++) {
      const o = (J.haltere + side) * 12, sign = side === 0 ? 1 : -1;
      this.child(o, 0, PIVOT.haltere, PIVOT.thorax, sign);
      rotateX(jt, o, flutter * 0.7 * (this.random() * 2 - 1) + 0.04 * breathe);
    }

    this.wingFrames(0.33 * flick + 0.09 * rustle, flutterLift + 0.05 * flick + 0.035 * rustle - 0.022 * this.back);
    this.legs(t, dt, push, frontOn, rearOn, antenna, wingClean, rearRub, sweep, rub, sweepS, vigour, pose.footHeight, probing);
  }

  /** Where an anchor is in the model's space. */
  anchorLocal(name: FlyAnchor, out: Float64Array): void {
    const s = this.scratch;
    let x = 0, y = 0, z = 0;
    switch (name) {
      case "mouth": x = PROBOSCIS.labellum * 0.75; y = PROBOSCIS.padDepth * smooth(0.4, 0.85, this.feed); break;
      case "head": x = HEAD.centre[0]; y = HEAD.centre[1] - PIVOT.neck[1]; z = HEAD.centre[2] - PIVOT.neck[2]; break;
      case "leftEye":
      case "rightEye": {
        const sign = name === "leftEye" ? 1 : -1;
        x = sign * (EYE.centre[0] + EYE.radii[0] * Math.cos(EYE.yaw));
        y = EYE.centre[1] - PIVOT.neck[1];
        z = EYE.centre[2] + EYE.radii[0] * Math.sin(EYE.yaw) - PIVOT.neck[2];
        break;
      }
      case "back": y = THORAX.centre[1] + THORAX.radii[1] + 0.02 - PIVOT.thorax[1]; break;
    }
    transformPoint(this.joints, ANCHOR_JOINT[name] * 12, x, y, z, s, 0);
    out[0] = s[0]; out[1] = s[1]; out[2] = s[2];
  }

  /** Joint `o` = parent `p` · T(pivot − parentPivot), with the pivot mirrored to the right side when `side` is -1. */
  private child(o: number, p: number, pivot: Vec3, parentPivot: Vec3, side: number): void {
    copy(this.joints, o, this.joints, p);
    translate(this.joints, o, pivot[0] * side - parentPivot[0], pivot[1] - parentPivot[1], pivot[2] - parentPivot[2]);
  }

  /** xorshift32, kept in a typed array so that storing it never boxes a number. */
  private random(): number {
    let x = this.seed[0];
    x ^= x << 13; x ^= x >>> 17; x ^= x << 5;
    this.seed[0] = x;
    return this.seed[0] / 4294967296;
  }

  private yieldToLoad(standing: boolean, pose: FlyPose, dt: number): void {
    const k = lag(dt, 0.035);
    this.windAhead = yieldToward(this.windAhead, standing ? signed(pose.windAhead ?? 0) : 0, k);
    this.windLeft = yieldToward(this.windLeft, standing ? signed(pose.windLeft ?? 0) : 0, k);
    this.headYaw = yieldToward(this.headYaw, standing ? signed(pose.touchHeadYaw ?? 0) : 0, k);
    this.headPitch = yieldToward(this.headPitch, standing ? signed(pose.touchHeadPitch ?? 0) : 0, k);
    this.back = yieldToward(this.back, standing ? clamp01(pose.touchBack ?? 0) : 0, k);
    this.rear = yieldToward(this.rear, standing ? clamp01(pose.touchRear ?? 0) : 0, k);
  }

  private updateWipe(pose: FlyPose, free: boolean, feed: number, dt: number): void {
    // A bitter contact can end the frame before the feeding command falls.
    // Only animate the withdrawal the brain allows, once per taste or meal.
    const bitter = clamp01(pose.bitter ?? 0);
    if (bitter > 0.15 && (!this.bitterContact || feed)) this.bitterPending = 0.25;
    else if (bitter <= 0.15) this.bitterPending = Math.max(0, this.bitterPending - dt);
    this.bitterContact = bitter > (this.bitterContact ? 0.1 : 0.15);
    if (free && this.bitterPending && this.groomBlend === 0 && this.tuck === 0) {
      if (!this.wipe) this.wipeTime = 0;
      this.bitterPending = 0;
    }
    if (!free || this.wipeTime >= WIPE_DURATION) {
      this.wipeTime = WIPE_DURATION;
      this.wipe = toward(this.wipe, 0, 10, dt);
    } else {
      const t = this.wipeTime += dt;
      this.wipe = smooth(0.07, 0.22, t) * (1 - smooth(0.46, WIPE_DURATION, t));
    }
  }

  private breathe(dt: number, active: boolean): number {
    // Pump in small bouts at rest. A negative phase is the pause between
    // bouts, skipped while the abdomen is recovering from exertion.
    this.recovery = active ? 1 : Math.max(0, this.recovery - dt / 8);
    if (active && this.breathPhase < 0) this.breathPhase = 0;
    this.breathPhase += dt * ((0.65 + 0.9 * this.recovery) * (1 - this.sleep) + 0.23 * this.sleep);
    if (this.breathPhase >= 1) {
      this.breathPhase--;
      if (--this.breaths === 0) {
        this.breaths = this.random() < 0.5 ? 2 : 3;
        if (this.recovery < 0.2) this.breathPhase -= (0.4 + this.random()) * (1 - this.sleep);
      }
    }
    return this.breathPhase <= 0 ? 0 : Math.sin(TAU * this.breathPhase) * (0.85 + this.recovery) * (1 - 0.72 * this.sleep);
  }

  private updateIdle(dt: number, busy: number, pose: FlyPose): void {
    const calm = 1 - Math.min(1, busy * 1.5);
    this.nextHead -= dt;
    if (this.nextHead <= 0) {
      this.nextHead = 0.7 + this.random() * 2.6;
      this.idleTarget[0] = (this.random() - 0.5) * 0.3 * calm;
      this.idleTarget[1] = (this.random() - 0.5) * 0.14 * calm;
    }
    const left = clamp01(pose.odorLeft ?? 0), right = clamp01(pose.odorRight ?? 0);
    const scent = Math.max(left, right), bias = 0.15 * (left - right);
    this.nextAntenna -= dt * (1 + 3 * scent);
    if (this.nextAntenna <= 0) {
      this.nextAntenna = 0.25 + this.random() * 1.8;
      const both = this.random() < 0.6;
      const yaw = (this.random() - 0.3) * 0.25, pitch = (this.random() - 0.5) * 0.25;
      for (let side = 0; side < 2; side++) {
        if (!both && side === 1) break;
        this.idleTarget[2 + side * 2] = yaw;
        this.idleTarget[3 + side * 2] = pitch;
      }
    }
    // Finish a glance in a few frames, then hold until the next saccade.
    const kh = Math.min(1, dt * 42), ka = lag(dt, 0.04);
    for (let i = 0; i < 2; i++) this.idle[i] += (this.idleTarget[i] * calm - this.idle[i]) * kh;
    for (let i = 2; i < 6; i += 2) {
      const yaw = this.idleTarget[i] + (i === 2 ? bias : -bias);
      this.idle[i] += (yaw * (1 - this.sleep) - this.idle[i]) * ka;
      this.idle[i + 1] += ((this.idleTarget[i + 1] - 0.11 * scent) * (1 - this.sleep) - this.idle[i + 1]) * ka;
    }

    // Now and then a resting fly shifts a foot.
    this.nextFidget -= dt;
    if (this.nextFidget <= 0) {
      this.nextFidget = 2.5 + this.random() * 6;
      if (calm > 0.9) {
        const leg = Math.floor(this.random() * LEG_COUNT), i = leg * 3;
        this.fidget[i] = (this.random() - 0.5) * 0.06;
        this.fidget[i + 2] = (this.random() - 0.5) * 0.06;
      }
    }
    if (calm < 0.5) this.fidget.fill(0);
  }

  private proboscis(t: number): void {
    const jt = this.joints, s = this.scratch, head = J.head * 12;
    // Schwarz et al. 2017 doi:10.7554/eLife.19892: rostrum lift,
    // haustellum extension, labellar extension, then lobe spreading.
    // Overlapping windows preserve a continuous reverse order on withdrawal.
    const r = smooth(0.05, 0.45, this.feed);
    const e = smooth(0.2, 0.7, this.feed);
    const l = smooth(0.4, 0.85, this.feed);
    const pad = smooth(0.65, 0.95, this.feed);

    const forwardLength = Math.hypot(jt[head + 2], jt[head + 10]) || 1;
    const forwardX = jt[head + 2] / forwardLength, forwardZ = jt[head + 10] / forwardLength;
    transformPoint(jt, head, 0, PIVOT.proboscis[1] - PIVOT.neck[1], PIVOT.proboscis[2] - PIVOT.neck[2], s, 0);
    const targetX = s[0] + forwardX * 0.06, targetZ = s[2] + forwardZ * 0.06;
    this.sagittal(head, -1.25, s, 9);
    if (r > 0) {
      // A fixed-length two-link reach keeps the pads seated as the head
      // breathes. The cuticular stem must not telescope to imitate pumping.
      const drop = s[1] - PROBOSCIS.padDepth;
      const distance = Math.hypot(drop, 0.06), lr = PROBOSCIS.rostrum, lh = PROBOSCIS.haustellum;
      const cosine = Math.max(-1, Math.min(1, (lr * lr + distance * distance - lh * lh) / (2 * lr * distance)));
      const angle = Math.atan2(0.06, drop) - Math.acos(cosine);
      const horizontal = Math.sin(angle);
      s[9] += (forwardX * horizontal - s[9]) * r;
      s[10] += (-Math.cos(angle) - s[10]) * r;
      s[11] += (forwardZ * horizontal - s[11]) * r;
      const length = Math.hypot(s[9], s[10], s[11]) || 1;
      s[9] /= length; s[10] /= length; s[11] /= length;
    }
    this.alongLateral(J.rostrum * 12, head, s[0], s[1], s[2], s[9], s[10], s[11]);
    transformPoint(jt, J.rostrum * 12, PROBOSCIS.rostrum, 0, 0, s, 3);
    const dx = targetX - s[3], dy = PROBOSCIS.padDepth - s[4], dz = targetZ - s[5];
    const reach = Math.hypot(dx, dy, dz) || 1;
    this.sagittal(head, 1.4, s, 12);
    let ax = s[12] + (dx / reach - s[12]) * e, ay = s[13] + (dy / reach - s[13]) * e, az = s[14] + (dz / reach - s[14]) * e;
    const al = Math.hypot(ax, ay, az) || 1;
    ax /= al; ay /= al; az /= al;
    const length = PROBOSCIS.haustellum;
    this.alongLateral(J.haustellum * 12, head, s[3], s[4], s[5], ax, ay, az);
    transformPoint(jt, J.haustellum * 12, length, 0, 0, s, 6);

    // The labellum: folded up against the face at rest, its pad pressed flat to the surface when feeding.
    this.sagittal(head, 2.4, s, 15);
    let lx = s[15] * (1 - l) + forwardX * l, ly = s[16] * (1 - l), lz = s[17] * (1 - l) + forwardZ * l;
    const ll = Math.sqrt(lx * lx + ly * ly + lz * lz);
    lx /= ll; ly /= ll; lz /= ll;
    const lab = J.labellum * 12;
    // Both pads seat on the same plane even when a gust rolls the head.
    this.alongLateral(lab, head, s[6], s[7], s[8], lx, ly, lz, l);
    // Its two lobes spread open on the food and work in quick pulses.
    const spread = 1 + pad * (0.3 + 0.025 * Math.sin(TAU * LABELLAR_HZ * t));
    jt[lab + 2] *= spread; jt[lab + 6] *= spread; jt[lab + 10] *= spread;
  }

  /** Writes the model-space direction at `angle` in the head's sagittal plane (0 straight down, π/2 forward). */
  private sagittal(head: number, angle: number, out: Float64Array, o: number): void {
    const jt = this.joints, dy = -Math.cos(angle), dz = Math.sin(angle);
    out[o] = jt[head + 1] * dy + jt[head + 2] * dz;
    out[o + 1] = jt[head + 5] * dy + jt[head + 6] * dz;
    out[o + 2] = jt[head + 9] * dy + jt[head + 10] * dz;
  }

  /** A frame at (x, y, z) with x along (ax, ay, az) and z toward the head's left. */
  private alongLateral(o: number, head: number, x: number, y: number, z: number, ax: number, ay: number, az: number, level = 0): void {
    const jt = this.joints;
    const nx = jt[head], ny = jt[head + 4] * (1 - level), nz = jt[head + 8];
    let yx = ny * az - nz * ay, yy = nz * ax - nx * az, yz = nx * ay - ny * ax;
    const yl = Math.sqrt(yx * yx + yy * yy + yz * yz) || 1;
    yx /= yl; yy /= yl; yz /= yl;
    setFrame(jt, o, ax, ay, az, yx, yy, yz, ay * yz - az * yy, az * yx - ax * yz, ax * yy - ay * yx, x, y, z);
  }

  private settleFeet(target: ArrayLike<number> | undefined, dt: number) {
    if (!this.uneven && !(target && (target[0] || target[1] || target[2] || target[3] || target[4] || target[5]))) return;
    const k = lag(dt, 0.022);
    this.uneven = false;
    for (let leg = 0; leg < LEG_COUNT; leg++) {
      const h = Math.max(-0.12, Math.min(0.12, finite(target?.[leg] ?? 0)));
      const offset = this.footHeight[leg] = yieldToward(this.footHeight[leg], h, k);
      if (offset) this.uneven = true;
    }
  }

  private legs(t: number, dt: number, push: number, groomOn: number, rearOn: number, antenna: number, wingClean: number, rearRub: number, sweep: number, rub: number, sweepS: number, vigour: number, footHeight: ArrayLike<number> | undefined, probing: number): void {
    const jt = this.joints, s = this.scratch, L = this.leg;
    const ground = 1 - ease(this.tuck);

    // Homes: crouching draws the middle legs in under the body, grooming brings them forward.
    for (let leg = 0; leg < LEG_COUNT; leg++) {
      const i = leg * 3, pair = legPair(leg);
      const inward = pair === 1 ? 1 - 0.2 * this.crouch : 1 - 0.06 * this.crouch;
      this.home[i] = this.restHome[i] * inward + this.fidget[i];
      this.home[i + 2] = this.restHome[i + 2] + this.fidget[i + 2] + (pair === 1 ? 0.05 * groomOn : 0) + (pair === 2 ? 0.03 * groomOn : 0);
    }
    if (this.airborne && (this.flight > 0.5 || this.tuck > 0.5)) this.gait.reset(this.home);
    else this.gait.update(this.travelSpeed, this.travelTurn, dt, this.home);
    // Push off the old support before releasing its height into the tuck.
    if (this.airborne) {
      if (this.uneven && this.airTime >= 0.05) this.settleFeet(undefined, dt);
    } else if (footHeight || this.uneven) this.settleFeet(footHeight, dt);
    // Let the last walking steps settle before borrowing a support leg.
    this.probeTime = probing && !this.gait.swinging.includes(1) ? this.probeTime + dt : 0;

    const thorax = 0;
    for (let leg = 0; leg < LEG_COUNT; leg++) {
      const i = leg * 3, pair = legPair(leg), side = legSide(leg), spec = LEGS[pair];
      transformPoint(jt, thorax, this.hipLocal[i], this.hipLocal[i + 1], this.hipLocal[i + 2], L.hip, 0);
      rotateVector(jt, thorax, this.coxaLocal[i], this.coxaLocal[i + 1], this.coxaLocal[i + 2], L.coxaRest);

      // On the ground: the gait's foot, the tarsus lying along the ground pointing away from the hip.
      const feet = this.gait.feet, lifted = this.gait.lifted[leg];
      let fx = feet[i], fy = feet[i + 1] + FOOT_CLEARANCE - 0.1 * push, fz = feet[i + 2];
      if (probing && pair === 0) {
        const u = this.probeTime - 0.16 - leg * 0.52;
        const tap = probing * smooth(0, 0.18, u) * (1 - smooth(0.22, 0.44, u));
        fx -= side * 0.016 * tap;
        fy += 0.055 * tap;
        fz += 0.062 * tap;
      }
      let hx = fx - L.hip[0], hz = fz - L.hip[2];
      const hl = Math.sqrt(hx * hx + hz * hz) || 1;
      hx /= hl; hz /= hl;
      // The cleaning and flight blends below take the foot off this support.
      if (this.uneven) {
        let h = this.footHeight[leg] * (1 - lifted);
        if (h < 0) {
          // At full stride a deep step down would pull the claw sideways.
          // Reserve a little reach for the bends at the coxa and ankle.
          const span = spec.coxa + spec.femur + spec.tibia + spec.basitarsus + spec.tarsus - 0.018;
          const drop = Math.sqrt(Math.max(0, span * span - hl * hl));
          h = Math.max(h, Math.min(0, L.hip[1] - fy - drop));
        } else if (h > 0 && pair === 0 && hl < 0.32) {
          // Splay a high forefoot under the head so its ankle clears the coxa.
          const angle = side * 0.55 * smooth(0.32, 0.25, hl) * smooth(0, 0.06, h);
          const c = Math.cos(angle), s = Math.sin(angle), x = hx;
          hx = c * x + s * hz;
          hz = c * hz - s * x;
        }
        fy += h;
      }
      const g = 0.14 + 0.9 * lifted + 0.4 * push, b = 0.62 + 0.45 * lifted + 0.3 * push;
      const cg = Math.cos(g), cb = Math.cos(b);
      let dx = hx * cg, dy = -Math.sin(g), dz = hz * cg;
      let bx = hx * cb, by = -Math.sin(b), bz = hz * cb;
      let px = side * spec.knee[0], py = spec.knee[1], pz = spec.knee[2];

      // Use the same reach and support as front grooming. On interruption
      // the tarsi come down briefly while the new command takes over.
      const w = pair === 0 ? Math.max(groomOn, this.wipe) : 0;
      if (w > 0) {
        const head = J.head * 12;
        if (this.wipe > groomOn) {
          // Wipe across each folded pad twice, then flick clear of the
          // face. Attach the stroke to the posed labellum through recoil.
          const phase = Math.min(2, Math.max(0, (this.wipeTime - 0.19) / 0.13));
          const reach = 0.5 - 0.5 * Math.cos(TAU * phase);
          const flick = smooth(0.44, 0.52, this.wipeTime);
          transformPoint(jt, J.labellum * 12, 0.02, PROBOSCIS.padDepth + 0.003 + 0.03 * flick,
            side * (0.042 - 0.036 * reach + 0.04 * flick), s, 9);
          s[3] = -side * 0.85; s[4] = 0.35; s[5] = 0.4;
          s[6] = -side * 0.35; s[7] = 0.7; s[8] = 0.65;
        } else {
          this.groomTarget(side, sweep, rub, sweepS, vigour, s);
          transformPoint(jt, head, s[0], s[1], s[2], s, 9);
        }
        rotateVector(jt, head, s[3], s[4], s[5], s, 12);
        rotateVector(jt, head, s[6], s[7], s[8], s, 15);
        if (antenna > 0) {
          const q = -0.75 + 1.5 * s[21], radial = ANTENNA.width * Math.sqrt(1 - q * q) + s[22];
          const a = ANTENNA.funiculusAxis, c = ANTENNA.centre, n = ANTENNA.outward;
          const x = side * (c[0] + a[0] * ANTENNA.length * q + n[0] * radial);
          const y = c[1] + a[1] * ANTENNA.length * q + n[1] * radial;
          const z = c[2] + a[2] * ANTENNA.length * q;
          transformPoint(jt, (J.antenna + (side > 0 ? 0 : 1)) * 12, x, y, z, s, 18);
          const blend = antenna * sweep;
          s[9] += (s[18] - s[9]) * blend; s[10] += (s[19] - s[10]) * blend; s[11] += (s[20] - s[11]) * blend;
        }
        fx += (s[9] - fx) * w; fy += (s[10] - fy) * w; fz += (s[11] - fz) * w;
        dx += (s[12] - dx) * w; dy += (s[13] - dy) * w; dz += (s[14] - dz) * w;
        bx += (s[15] - bx) * w; by += (s[16] - by) * w; bz += (s[17] - bz) * w;
        px += (side * 0.7 - px) * w; py += (0.1 - py) * w; pz += (0.7 - pz) * w;
      }

      if (pair === 2 && rearOn > 0) {
        // A contact stroke runs forward along the ipsilateral abdomen/wing;
        // its return clears the cuticle. Tarsi point back along the surface.
        const u = (this.groomPhase + (side > 0 ? 0 : 0.08)) % 1;
        const stroke = u < 0.65 ? smooth(0, 0.65, u) : 1 - smooth(0.65, 1, u);
        const clear = u < 0.65 ? 0 : 0.035 * Math.sin(Math.PI * (u - 0.65) / 0.35);
        const rubPhase = TAU * this.groomPhase * 2 + (side > 0 ? 0 : Math.PI);
        // Follow the posed cuticle and wing, including crop swelling and
        // breathing, rather than sweeping an orbit outside their surfaces.
        const q = -0.62 + 0.85 * stroke, t = (1 - q) / 2, radius = Math.sqrt(1 - q * q);
        let start = 0, within = 0;
        for (let seg = 0; seg < ABDOMINAL_SEGMENTS.length; seg++) {
          const end = ABDOMINAL_SEGMENTS[seg];
          if (t <= end) { within = (t - start) / (end - start); break; }
          start = end;
        }
        const ridge = 1 + 0.018 * ease(within), offset = 0.003 + clear;
        const z = ABDOMEN.centre[2] + ABDOMEN.radii[2] * q;
        const x = side * (ABDOMEN.radii[0] * radius * 0.8660254 * ridge + 0.8660254 * offset);
        const y = ABDOMEN.centre[1] + ABDOMEN.radii[1] * radius * 0.5 * ridge * 0.93 - 0.04 * t * t + 0.5 * offset;
        const joint = z < PIVOT.abdomenTip[2] ? J.abdomenTip : J.abdomen;
        const pivot = joint === J.abdomenTip ? PIVOT.abdomenTip : PIVOT.abdomen;
        transformPoint(jt, joint * 12, x - pivot[0], y - pivot[1], z - pivot[2], s, 9);
        if (wingClean > 0) {
          transformPoint(this.wings, (side > 0 ? 0 : WING_COPIES) * 12, (0.3 + 0.3 * stroke) * WING.length, -0.04 * WING.length, 0, s, 18);
          s[19] += offset;
          s[9] += (s[18] - s[9]) * wingClean; s[10] += (s[19] - s[10]) * wingClean; s[11] += (s[20] - s[11]) * wingClean;
        }
        if (rearRub > 0) {
          transformPoint(jt, thorax, side * 0.012, -0.17 + 0.016 * Math.cos(rubPhase), -0.49 + 0.035 * Math.sin(rubPhase), s, 18);
          s[9] += (s[18] - s[9]) * rearRub; s[10] += (s[19] - s[10]) * rearRub; s[11] += (s[20] - s[11]) * rearRub;
        }
        rotateVector(jt, thorax, side * -0.2, -0.3, -0.93, s, 12);
        rotateVector(jt, thorax, side * -0.15, 0.4, -0.9, s, 15);
        fx += (s[9] - fx) * rearOn; fy += (s[10] - fy) * rearOn; fz += (s[11] - fz) * rearOn;
        dx += (s[12] - dx) * rearOn; dy += (s[13] - dy) * rearOn; dz += (s[14] - dz) * rearOn;
        bx += (s[15] - bx) * rearOn; by += (s[16] - by) * rearOn; bz += (s[17] - bz) * rearOn;
        px += (side * 0.9 - px) * rearOn; py += (0.4 - py) * rearOn; pz += (-0.6 - pz) * rearOn;
      }

      // In the air: folded and trailing, with a little swing from the airflow.
      const a = 1 - ground;
      if (a > 0) {
        const tk = TUCK[pair], wob = 0.012 * Math.sin(TAU * (3.1 + leg * 0.37) * t + leg);
        transformPoint(jt, thorax, side * tk.foot[0], tk.foot[1] + wob, tk.foot[2], s, 9);
        rotateVector(jt, thorax, side * tk.distal[0], tk.distal[1], tk.distal[2], s, 12);
        rotateVector(jt, thorax, side * tk.basal[0], tk.basal[1], tk.basal[2], s, 15);
        rotateVector(jt, thorax, side * tk.knee[0], tk.knee[1], tk.knee[2], s, 18);
        fx += (s[9] - fx) * a; fy += (s[10] - fy) * a; fz += (s[11] - fz) * a;
        dx += (s[12] - dx) * a; dy += (s[13] - dy) * a; dz += (s[14] - dz) * a;
        bx += (s[15] - bx) * a; by += (s[16] - by) * a; bz += (s[17] - bz) * a;
        px += (s[18] - px) * a; py += (s[19] - py) * a; pz += (s[20] - pz) * a;
      }

      const dl = Math.sqrt(dx * dx + dy * dy + dz * dz) || 1, bl = Math.sqrt(bx * bx + by * by + bz * bz) || 1;
      L.foot[0] = fx; L.foot[1] = fy; L.foot[2] = fz;
      L.distal[0] = dx / dl; L.distal[1] = dy / dl; L.distal[2] = dz / dl;
      L.basal[0] = bx / bl; L.basal[1] = by / bl; L.basal[2] = bz / bl;
      L.pole[0] = px; L.pole[1] = py; L.pole[2] = pz;
      this.footError[leg] = solveLeg(spec, L, jt, (J.leg + leg * LEG_SEGMENTS) * 12, this.bends, i);
    }
  }

  /**
   * A front leg's claw target and tarsus directions while grooming, in the
   * head's frame (relative to the neck), written to s[0..8]: sweeping over
   * the eye from the back of the head to the face, or rubbing against the
   * other front leg below the face.
   */
  private groomTarget(side: number, sweep: number, rub: number, sweepS: number, vigour: number, s: Float64Array): void {
    const ex = EYE.centre[0], ey = EYE.centre[1] - PIVOT.neck[1], ez = EYE.centre[2] - PIVOT.neck[2];
    const ax = EYE.radii[0], ay = EYE.radii[1], az = EYE.radii[2];
    const lag = side > 0 ? 0 : 0.06;
    let u = sweepS - lag;
    u -= Math.floor(u);
    const forward = u < 0.62;
    const p = forward ? smooth(0, 0.62, u) : 1 - smooth(0.62, 1, u);
    const reach = 0.55 + 0.45 * vigour;
    const psi = -0.5 + 2.7 * p * reach;
    const off = forward ? 0.003 : 0.035 * Math.sin(Math.PI * (u - 0.62) / 0.38);
    const lx = ax * EYE_SWEEP_X, lz = az * EYE_SWEEP_R * Math.sin(psi);
    const sx = ex + lx * EYE_C - lz * EYE_S + off;
    const sy = ey + ay * EYE_SWEEP_R * Math.cos(psi), sz = ez + lx * EYE_S + lz * EYE_C;
    s[21] = p; s[22] = off;
    // The tarsus lies back along the eye, the leg coming up from below.
    let tx = -0.35, ty = ay * Math.sin(psi), tz = -az * Math.cos(psi);
    const tl = Math.sqrt(tx * tx + ty * ty + tz * tz);
    tx /= tl; ty /= tl; tz /= tl;
    const bx0 = 0.5 * tx + 0.2, by0 = 0.5 * ty + 0.85, bz0 = 0.5 * tz + 0.1;

    // Rubbing: the tarsi cross under the face and slide against each other.
    const rubPhase = TAU * (2 * this.groomPhase) + (side > 0 ? 0 : Math.PI);
    const amp = 0.02 + 0.02 * vigour;
    const rx = -0.018, ry = -0.12 + 0.012 * Math.cos(rubPhase), rz = 0.18 + amp * Math.sin(rubPhase);
    const rdx = -0.85, rdy = 0.15, rdz = 0.5;
    const rbx = -0.35, rby = 0.55, rbz = 0.75;

    const w = sweep, v = rub;
    s[0] = side * (sx * w + rx * v);
    s[1] = sy * w + ry * v;
    s[2] = sz * w + rz * v;
    s[3] = side * (tx * w + rdx * v); s[4] = ty * w + rdy * v; s[5] = tz * w + rdz * v;
    s[6] = side * (bx0 * w + rbx * v); s[7] = by0 * w + rby * v; s[8] = bz0 * w + rbz * v;
  }

  private wingFrames(spread: number, liftTip: number): void {
    const wf = this.wings, f = this.frame, jt = this.joints;
    const fly = this.flight;
    const strength = Math.max(this.beat, fly);
    const amplitude = (0.35 + 1.4 * this.beat) * (1 - fly) + (2.45 + 0.3 * this.beat) * fly;
    const mean = 0.75 * (1 - fly) + 0.2 * fly;
    const lift = 0.16 * (1 - fly) + 0.04 * fly + 0.25 * this.crouch;
    const tilt = 0.3 * fly * this.open;
    const jitter = (this.random() * 0.5) / WING_COPIES;
    const bright = Math.floor(this.random() * WING_COPIES);
    let haze = 0;

    // The left wing (w 0) and the right (w 1, its mirror image); the singing one held out on its own.
    for (let w = 0; w < 2; w++) {
      const song = (w === 0) === (this.singSide > 0) ? this.sing : 0;
      const open = Math.max(w === 0 ? this.open : this.rightOpen, song);
      // A folded wing can lift or scissor without producing a beat or haze.
      const settle = this.landingTime - w * RIGHT_DELAY;
      const tuck = settle > 0.26 && settle < 0.42 ? 0.035 * Math.sin(Math.PI * (settle - 0.26) / 0.16) : 0;
      const folded = Math.PI / 2 + 0.13 - spread + tuck;
      const blur = open * smooth(0, 0.08, Math.max(strength, song));
      haze = Math.max(haze, blur);
      const arc = amplitude * (1 - song) + SONG_ARC * song;
      const centre = mean * (1 - song) + SONG_ANGLE * song;
      const rotationStrength = Math.max(strength, song * 0.12);
      const elevationStrength = Math.max(strength, song * 0.2);
      const raise = (lift - 0.25 * this.crouch * open) * (1 - song) + SONG_LIFT * song;
      for (let c = 0; c < WING_COPIES; c++) {
        // An imperceptible blur needs only its solid copy's frame. Reusing
        // that frame avoids posing seven invisible copies on each side.
        if (c > 0 && blur < 1e-5) {
          const o = (w * WING_COPIES + c) * 12;
          copy(wf, o, wf, w * WING_COPIES * 12);
          this.wingAlpha[w * WING_COPIES + c] = 0;
          continue;
        }
        const phase = jitter + blur * (c / WING_COPIES) * 0.5;
        const sweepAngle = open ? centre + 0.5 * arc * Math.cos(TAU * phase) : 0;
        const elevation = blur ? raise + 0.07 * Math.sin(2 * TAU * phase) * blur * elevationStrength : raise;
        const rotation = blur ? 0.7 * Math.sin(TAU * phase) * blur * rotationStrength : 0;
        const strokeAngle = folded * (1 - open) + sweepAngle * open;
        const elev = (liftTip - 0.1) * (1 - open) + elevation * open;
        const alpha = (c === 0 ? 1 : 0) * (1 - blur) + blur * (0.16 + (c === bright ? 0.2 : 0));

        // A left wing relative to the thorax: hinge, stroke plane, sweep, elevation, rotation.
        identity(f, 0);
        translate(f, 0, PIVOT.wing[0] - PIVOT.thorax[0], PIVOT.wing[1] - PIVOT.thorax[1], PIVOT.wing[2] - PIVOT.thorax[2]);
        rotateX(f, 0, tilt);
        rotateY(f, 0, strokeAngle);
        rotateZ(f, 0, elev);
        rotateX(f, 0, rotation * open + Math.PI / 2);
        if (w === 1) {
          // The right wing is the mirror image (and lies just under the left where they overlap).
          mirrorFrame(f, 0);
          f[7] -= 0.004 * (1 - open);
        }
        multiply(wf, (w * WING_COPIES + c) * 12, jt, 0, f, 0);
        this.wingAlpha[w * WING_COPIES + c] = alpha;
      }
    }
    this.wingHaze = haze * 0.5;
  }
}

/** out[oi..] = rotation part of m · (x, y, z). */
function rotateVector(m: Float32Array, o: number, x: number, y: number, z: number, out: Float64Array, oi = 0): void {
  out[oi] = m[o] * x + m[o + 1] * y + m[o + 2] * z;
  out[oi + 1] = m[o + 4] * x + m[o + 5] * y + m[o + 6] * z;
  out[oi + 2] = m[o + 8] * x + m[o + 9] * y + m[o + 10] * z;
}

/** Reflects a frame through the x = 0 plane and keeps it right-handed by recomputing its z axis. */
function mirrorFrame(m: Float64Array, o: number): void {
  m[o] = -m[o]; m[o + 1] = -m[o + 1]; m[o + 3] = -m[o + 3];
  const xx = m[o], xy = m[o + 4], xz = m[o + 8], yx = m[o + 1], yy = m[o + 5], yz = m[o + 9];
  m[o + 2] = xy * yz - xz * yy;
  m[o + 6] = xz * yx - xx * yz;
  m[o + 10] = xx * yy - xy * yx;
}
