// A lesson's objective, followed from what really happens: the smell at the
// fly's antennae, its Kenyon cells firing, the sugar it tastes or the ball's
// swoop, and the dopamine neurons that teach the smell's synapses (the
// brain's display readouts, packages/brain/README.md, Learning). Nothing here
// decides what the fly learns: the brain's rule does that whether or not a
// lesson runs. This counts the moments the rule can act on, so that the
// lesson can say when it has given the brain enough of them.
//
// The rule: a Kenyon cell's eligibility is 1 as it fires and decays with
// τ = 2 s; a dopamine neuron's spike weakens the synapses of the cells still
// eligible. So a pairing is dopamine within τ of Kenyon cells firing. The
// brain reports all the Kenyon cells' rate, not one smell's: they count as
// this smell's only while this smell is at the antennae. Another smell there
// at the same time fires its own cells too, and the reading after says which
// moved.

import type { LessonKind } from "./catalog.ts";

export const LESSON = {
  /** The Kenyon cells' eligibility time constant, s (learning.ts, README "The rule"). */
  tau: 2,
  /**
   * The Kenyon cells' mean rate (Hz over all 4,062 of them) above which they
   * count as firing: none fire at rest; a scent drop's smell at a fly's head
   * keeps them at 0.01 (vinegar) to 0.9 Hz (banana). This is about four
   * spikes a second among them.
   */
  kcOn: 0.001,
  /**
   * The teaching dopamine neurons' mean rate (Hz) above which they count as
   * firing: sugar drives the PAM cells at 20 Hz; the swoop's loom takes the
   * PPL1 cells to 4 to 15 Hz; at rest both are silent.
   */
  danOn: 3,
  /** The rate shown as full in the display, Hz: what sugar drives the PAM cells to, and near what a full loom fires PPL1 at. */
  danFull: 20,
  // Each goal is a step, not the whole climb: a fresh fly's first lesson moved
  // the taught reading by about a quarter to a half (docs/playing.md, What a
  // lesson does), and a few lessons more come near where it settles.
  sweet: {
    /** Seconds of sugar-linked dopamine while the smell's cells are eligible. */
    goal: 5,
    /** The longest a lesson runs, s. */
    most: 75,
  },
  fright: {
    /** Swoops whose PPL1 burst came while the smell's cells were eligible. */
    goal: 5,
    most: 75,
    /** PPL1 answers a swoop's loom during and just after it: this long after the ball is gone still counts as its answer, s. */
    after: 1.5,
  },
} as const;

/** What the game reads once a frame for the objective. */
export type LessonSample = {
  /** Seconds since the last sample. */
  dt: number;
  /** The lesson's smell at the antennae, the stronger of the two, 0 to 1. */
  smell: number;
  /** The Kenyon cells' mean rate, Hz. */
  kc: number;
  /** The teaching dopamine neurons' mean rate, Hz (PAM for sweet, PPL1 for fright). */
  dan: number;
  /** Sweet: the sugar it tastes (the sweet sense), 0 to 1. */
  sugar: number;
  /** Fright: the ball is swooping. */
  ball: boolean;
};

export type LessonEnd = "done" | "time" | "stopped";

export class Objective {
  readonly kind: LessonKind;
  readonly goal: number;
  readonly most: number;
  /** Seconds since it began. */
  elapsed = 0;
  /** Paired seconds (sweet) or paired swoops (fright), toward `goal`. */
  progress = 0;
  /** The smell's cells' eligibility now, 0 to 1: 1 while they fire, decaying with τ after. */
  eligibility = 0;
  /** The smell is at its antennae now. */
  smelling = false;
  /** Sugar is tasted now, or the ball is swooping (or was, within `after`). */
  stimulus = false;
  /** The dopamine neurons' rate on the display's scale, 0 to 1. */
  dopamine = 0;
  /** This step's dopamine came while the cells were eligible. */
  pairing = false;
  /** Fright: swoops so far, paired or not. */
  swoops = 0;
  ended: LessonEnd | null = null;
  #sinceKc = Infinity;
  #sinceBall = Infinity;
  #ballWas = false;
  /** Fright: this swoop has already been counted. */
  #counted = false;

  constructor(kind: LessonKind) {
    this.kind = kind;
    this.goal = LESSON[kind].goal;
    this.most = LESSON[kind].most;
  }

  /** The window is open: the smell's cells fired within the last τ. */
  get eligible() {
    return this.#sinceKc <= LESSON.tau;
  }

  /** Progress as a share of the goal, 0 to 1. */
  get share() {
    return Math.min(1, this.progress / this.goal);
  }

  /** Once a frame. After it ends it still follows the senses and the rates, for the display, and counts nothing more. */
  step(s: LessonSample) {
    const counting = !this.ended;
    if (counting) this.elapsed += s.dt;
    this.smelling = s.smell > 0;
    this.#sinceKc = s.kc > LESSON.kcOn && this.smelling ? 0 : this.#sinceKc + s.dt;
    this.eligibility = Math.exp(-this.#sinceKc / LESSON.tau);
    this.dopamine = Math.min(1, Math.max(0, s.dan / LESSON.danFull));
    const firing = s.dan > LESSON.danOn;
    if (this.kind === "sweet") {
      this.stimulus = s.sugar > 0;
      this.pairing = counting && firing && this.stimulus && this.eligible;
      if (this.pairing) this.progress = Math.min(this.goal, this.progress + s.dt);
    } else {
      if (s.ball && !this.#ballWas) {
        this.swoops++;
        this.#counted = false;
      }
      this.#ballWas = s.ball;
      this.#sinceBall = s.ball ? 0 : this.#sinceBall + s.dt;
      this.stimulus = this.#sinceBall <= LESSON.fright.after;
      this.pairing = counting && firing && this.stimulus && this.eligible && !this.#counted;
      if (this.pairing) {
        this.#counted = true;
        this.progress++;
      }
    }
    if (!counting) return;
    if (this.progress >= this.goal) this.ended = "done";
    else if (this.elapsed >= this.most) this.ended = "time";
  }

  stop() {
    this.ended ??= "stopped";
  }
}
