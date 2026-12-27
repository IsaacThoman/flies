// Motion for the cards: springs and tweens that move a number, stepped once a
// frame and never allocating. A spring is solved exactly for each step rather
// than integrated, so a long frame (the Apple TV drops one now and then) can't
// make it overshoot or blow up, and retargeting one mid-flight keeps its
// velocity: a card sent back where it came from turns round smoothly.

import { SHORT_FADE, uiPreferences } from "../preferences.ts";

const SETTLE = 1e-3;

/**
 * A damped spring towards `target`. `response` is about how long it takes to
 * get there (seconds: the period of its undamped swing); `damping` 1 is
 * critical (no overshoot), less bounces.
 */
export class Spring {
  // Starting numeric keeps the hot fields numeric as the spring moves.
  value = 0;
  target = 0;
  velocity = 0;
  #omega = 0;
  #zeta = 1;
  readonly #opacity: boolean;

  constructor(value = 0, response = 0.35, damping = 1, opacity = false) {
    this.value = value;
    this.target = value;
    this.#opacity = opacity;
    this.tune(response, damping);
  }

  /** How fast and how springy, from now on. Damping is held between 0.05 and 1. */
  tune(response: number, damping = 1) {
    this.#omega = (2 * Math.PI) / Math.max(1e-3, response);
    this.#zeta = Math.min(1, Math.max(0.05, damping));
    return this;
  }

  /** Heads for `target` from wherever it is, keeping its velocity, plus `kick` if given. */
  to(target: number, kick = 0) {
    this.target = target;
    this.velocity += kick;
    return this;
  }

  /** Is at `value`, still. */
  snap(value: number) {
    this.value = this.target = value;
    this.velocity = 0;
    return this;
  }

  get settled() {
    return this.value === this.target && this.velocity === 0;
  }

  /** Moves on `dt` seconds. True while it is still moving. */
  step(dt: number): boolean {
    if (this.settled) return false;
    if (uiPreferences.reduceMotion) {
      const gap = this.target - this.value;
      const change = dt / SHORT_FADE;
      if (!this.#opacity || Math.abs(gap) <= change) {
        this.snap(this.target);
        return false;
      }
      this.value += Math.sign(gap) * change;
      this.velocity = 0;
      return true;
    }
    const w = this.#omega;
    const x0 = this.value - this.target;
    const v0 = this.velocity;
    let x: number;
    let v: number;
    if (this.#zeta >= 1) {
      const e = Math.exp(-w * dt);
      const k = v0 + w * x0;
      x = (x0 + k * dt) * e;
      v = (v0 - w * k * dt) * e;
    } else {
      const a = this.#zeta * w;
      const wd = w * Math.sqrt(1 - this.#zeta * this.#zeta);
      const e = Math.exp(-a * dt);
      const c = Math.cos(wd * dt);
      const s = Math.sin(wd * dt);
      x = e * (x0 * c + ((v0 + a * x0) / wd) * s);
      v = e * (v0 * c - ((a * v0 + w * w * x0) / wd) * s);
    }
    // Settled once it is within a thousandth of a unit and slower than that per its own time scale.
    if (Math.abs(x) < SETTLE && Math.abs(v) < SETTLE * w) {
      this.value = this.target;
      this.velocity = 0;
      return false;
    }
    this.value = this.target + x;
    this.velocity = v;
    return true;
  }
}

export type Ease = (t: number) => number;
export const linear: Ease = (t) => t;
export const easeOut: Ease = (t) => 1 - (1 - t) * (1 - t) * (1 - t);
export const easeInOut: Ease = (t) => (t < 0.5 ? 4 * t * t * t : 1 - ((-2 * t + 2) * (-2 * t + 2) * (-2 * t + 2)) / 2);
/** Overshoots a little and comes back. */
export const easeOutBack: Ease = (t) => {
  const c = 1.70158;
  const u = t - 1;
  return 1 + (c + 1) * u * u * u + c * u * u;
};

/** A number going from one value to another over a fixed time. Starting it again starts from where it is now. */
export class Tween {
  value: number;
  from: number;
  target: number;
  duration = 0;
  elapsed = 0;
  ease: Ease = easeOut;

  constructor(value = 0) {
    this.value = this.from = this.target = value;
  }

  to(target: number, duration: number, ease: Ease = easeOut) {
    this.from = this.value;
    this.target = target;
    this.duration = Math.max(0, duration);
    this.elapsed = 0;
    this.ease = ease;
    if (this.duration === 0) this.value = target;
    return this;
  }

  snap(value: number) {
    this.value = this.from = this.target = value;
    this.duration = this.elapsed = 0;
    return this;
  }

  get settled() {
    return this.elapsed >= this.duration;
  }

  /** Moves on `dt` seconds. True while it is still moving. */
  step(dt: number): boolean {
    if (this.elapsed >= this.duration) return false;
    this.elapsed = Math.min(this.duration, this.elapsed + dt);
    const k = this.ease(this.elapsed / this.duration);
    this.value = this.from + (this.target - this.from) * k;
    if (this.elapsed >= this.duration) {
      this.value = this.target;
      return false;
    }
    return true;
  }
}
