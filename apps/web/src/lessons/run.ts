// A lesson in the world (docs/design.md, "Lessons"): the game sets the
// smell's scent drop down beside the fly's head, and marks the spot just ahead
// of its mouth, where the sugar goes or the ball will swoop, following the fly
// as it goes; the player does the rest with the hand. Should the fly walk off,
// the drop is set down by it again. The objective follows what the fly's
// senses and brain really report (objective.ts). At the start and the end
// the game asks the brain for what
// its mushroom body holds, and the smell's reading before and after is what
// the lesson shows: the brain's own synapses, read as the fly book reads them.

import { FLY_LENGTH, HEAD_AHEAD, HEAD_UP, MOUTH_AHEAD, STEP_UP } from "@fly/body";
import type { Food, Pantry, Vec3 } from "@fly/world";
import type { SmellMemoryReading } from "../smell-memory.ts";
import { SMELL_PROFILES } from "../smell-memory-map.ts";
import { lessonSmell } from "./catalog.ts";
import type { LessonKind, LessonSmell } from "./catalog.ts";
import { Objective } from "./objective.ts";
import type { LessonSample } from "./objective.ts";

/** Where the mark goes: where the hand rests for food while it follows the fly, so the sugar dropped there reaches its mouth (tools/hands.ts). */
export const MARK_AHEAD = (MOUTH_AHEAD + 0.3) * FLY_LENGTH;
/**
 * The scent drop is this far to the side of the mark (mm), on the side away
 * from the camera so it hides neither the fly nor the sugar: beside the sugar
 * rather than under it, and near enough that its smell at the antennae keeps
 * the Kenyon cells firing (banana's at about 0.5 Hz, vinegar's, the weakest,
 * a few hundredths).
 */
export const DROP_ASIDE = 2.2;
/** The fly has left the drop when its head is this far from it (mm) for AWAY seconds on its feet: the game sets it down by the fly again. */
export const LEFT = 5;
export const AWAY = 2.5;

/** The fly as the lesson sees it. */
export type LessonFly = {
  readonly body: {
    readonly position: Vec3;
    readonly yaw: number;
    readonly onFeet: boolean;
    point(ahead: number, up: number, side: number, out: Vec3): Vec3;
  };
  readonly sensed: { readonly sweet: number; readonly odor?: { readonly left: ArrayLike<number>; readonly right: ArrayLike<number> } };
  readonly pantry: Pantry;
  readonly world: { heightAt(x: number, z: number, y?: number): number };
};

/** What a lesson needs of the game. */
export type LessonHost = {
  /** The followed fly. */
  fly(): LessonFly;
  /** The followed fly's brain's latest rates (stats.rates), or null. */
  rates(): Readonly<Record<string, number>> | null;
  /** The ball is swooping now. */
  ballActive(): boolean;
  /** Where the camera is. */
  eye(): Vec3;
  /** Asks the brain for its memory now and scores it, resolving (never rejecting) with the reading, or null without one. */
  readMemory(): Promise<readonly SmellMemoryReading[] | null>;
};

/**
 * Running; settling, its drop gone, while what it set going ends (the smell's
 * cells stay eligible for a few τ, and a smell going away makes PPL1-γ1 fire
 * for 2 to 5 s, which teaches too: README, Learning); being read; read.
 */
export type LessonPhase = "running" | "settling" | "reading" | "result";
/** Seconds it settles before its memory is read: past both of those. */
export const SETTLE = 5;

/** The readouts (packages/brain, display only) the objective reads. */
export type LessonRates = { kc: string; sweet: string; fright: string };

const head: Vec3 = { x: 0, y: 0, z: 0 };

export class LessonRun {
  readonly smell: LessonSmell;
  readonly kind: LessonKind;
  readonly objective: Objective;
  /** Where the sugar goes, or the ball will swoop. */
  readonly mark: Vec3 = { x: 0, y: 0, z: 0 };
  phase: LessonPhase = "running";
  /** The readings at the start and at the end; undefined until the brain has answered. */
  before: readonly SmellMemoryReading[] | null | undefined;
  after: readonly SmellMemoryReading[] | null | undefined;
  /** How many times the drop has been set down. */
  placed = 0;
  readonly #host: LessonHost;
  readonly #rates: LessonRates;
  readonly #sample: LessonSample = { dt: 0, smell: 0, kc: 0, dan: 0, sugar: 0, ball: false };
  /** The odorant the smell is strongest in, and its strength at its source's edge. */
  readonly #odorant: number;
  readonly #peak: number;
  #drop: Food | null = null;
  /** The food on the table when it began: a sweet lesson's own sugar is what came after. */
  readonly #foodBefore: ReadonlySet<Food>;
  #away = 0;
  #settled = 0;

  constructor(host: LessonHost, smell: string, kind: LessonKind, rates: LessonRates) {
    const found = lessonSmell(smell);
    if (!found) throw new Error(`No lesson for the smell "${smell}"`);
    this.smell = found;
    this.kind = kind;
    this.objective = new Objective(kind);
    this.#host = host;
    this.#rates = rates;
    const profile = SMELL_PROFILES[smell];
    this.#peak = Math.max(...profile);
    this.#odorant = profile.indexOf(this.#peak);
    this.#foodBefore = new Set(host.fly().pantry.foods);
    this.#place();
    void host.readMemory().then((reading) => {
      this.before = reading;
    });
  }

  /** The mark belongs to a fly on a surface and one swing at a time. */
  get canUseMark() {
    return this.phase === "running" && this.#host.fly().body.onFeet && (this.kind === "sweet" || !this.#host.ballActive());
  }

  /** Once a frame while it runs or settles. */
  update(dt: number) {
    if (this.phase !== "running" && this.phase !== "settling") return;
    const host = this.#host, fly = host.fly();
    if (this.phase === "running") {
      fly.body.point(HEAD_AHEAD, HEAD_UP, 0, head);
      const drop = this.#drop;
      // The player's own food can push the oldest drop off the table (MAX_DROPPED); a swoop can send the fly away.
      const gone = !drop || !fly.pantry.foods.includes(drop);
      this.#follow(dt);
      const far = !!drop && Math.hypot(head.x - drop.x, head.z - drop.z) > LEFT;
      this.#away = far && fly.body.onFeet && !host.ballActive() ? this.#away + dt : 0;
      if (gone || this.#away > AWAY) this.#place();
    }

    const s = this.#sample;
    const rates = host.rates();
    const odor = fly.sensed.odor;
    s.dt = dt;
    s.smell = odor ? Math.max(odor.left[this.#odorant] ?? 0, odor.right[this.#odorant] ?? 0) / this.#peak : 0;
    s.kc = rates?.[this.#rates.kc] ?? 0;
    s.dan = rates?.[this.kind === "sweet" ? this.#rates.sweet : this.#rates.fright] ?? 0;
    s.sugar = fly.sensed.sweet;
    s.ball = host.ballActive();
    this.objective.step(s);
    if (this.phase === "running" && this.objective.ended) this.#finish();
    else if (this.phase === "settling" && (this.#settled += dt) >= SETTLE) this.#read();
  }

  /** The player ends it early: what it taught so far is read all the same. */
  stop() {
    if (this.phase !== "running") return;
    this.objective.stop();
    this.#finish();
  }

  /** Takes its drop away: the lesson is gone (a new one, a new place). */
  dispose() {
    if (this.#drop) this.#host.fly().pantry.remove(this.#drop);
    this.#drop = null;
  }

  /** This smell's reading, before or after. */
  reading(which: "before" | "after"): SmellMemoryReading | null {
    return this[which]?.find((r) => r.smell === this.smell.smell) ?? null;
  }

  /**
   * The lesson's table is cleared as it ends: its drop, and for a sweet lesson
   * the sugar dropped during it. Sugar left under the mouth while the smell's
   * cells are still eligible would go on teaching through the settling, many
   * times what the lesson itself did, so that one lesson would be the whole
   * climb rather than a step of it.
   */
  #finish() {
    this.phase = "settling";
    this.dispose();
    if (this.kind !== "sweet") return;
    const pantry = this.#host.fly().pantry;
    for (const food of [...pantry.foods]) if (food.kind === "sugar" && !this.#foodBefore.has(food)) pantry.remove(food);
  }

  #read() {
    this.phase = "reading";
    void this.#host.readMemory().then((reading) => {
      this.after = reading;
      this.phase = "result";
    });
  }

  #place() {
    const host = this.#host, fly = host.fly(), body = fly.body;
    if (this.#drop) fly.pantry.remove(this.#drop);
    const ax = Math.sin(body.yaw), az = Math.cos(body.yaw);
    const x = body.position.x + ax * MARK_AHEAD, z = body.position.z + az * MARK_AHEAD;
    // Across the fly's heading, to the side the camera isn't on.
    const side = az * (host.eye().x - body.position.x) - ax * (host.eye().z - body.position.z) > 0 ? -1 : 1;
    this.#drop = fly.pantry.drop(this.smell.drop, x + az * DROP_ASIDE * side, z - ax * DROP_ASIDE * side, body.position.y + STEP_UP);
    this.#follow(Infinity);
    this.#away = 0;
    this.placed++;
  }

  /** The mark eases after the spot ahead of the fly's mouth, as the hand does when it follows (tools/hands.ts). */
  #follow(dt: number) {
    const fly = this.#host.fly(), body = fly.body;
    const x = body.position.x + Math.sin(body.yaw) * MARK_AHEAD, z = body.position.z + Math.cos(body.yaw) * MARK_AHEAD;
    const k = Math.min(1, dt * 4);
    this.mark.x += (x - this.mark.x) * k;
    this.mark.z += (z - this.mark.z) * k;
    this.mark.y = fly.world.heightAt(this.mark.x, this.mark.z, body.position.y + STEP_UP);
  }
}

