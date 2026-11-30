// The first launch (docs/design.md, "Arrival"): from black, the place at the
// hour it is, the camera finding the fly; its name, kept with one press or
// typed; the Ring opening by itself on sugar, one press dropping it by the
// fly; and when it eats, its first notebook entry. Then it gets out of the way.
//
// This is only the order and the timing. The game does each step (game.ts):
// it films, opens the cards and drops the food, and tells this what really
// happened. Nothing here waits on the clock for the fly: the meal is the
// brain's, whenever it comes. A brain still downloading (on the web) is
// waited for after the name, with the world and the fly in view.

/**
 * - `dawn`: black, then the whole place, then the camera finding the fly.
 * - `name`: the name card.
 * - `wake`: named, the brain not yet running: the world and the fly, calm;
 *   a press goes into Play to look round, and the Ring is offered there once
 *   the brain is awake.
 * - `offer`: Play, the Ring open by itself on sugar.
 * - `meal`: food is down (or in hand); the fly's brain decides when it eats,
 *   and if it doesn't for a while, the arrival is over anyway.
 * - `fed`: it ate; the first entry arrives, then the way Home glows once.
 * - `done`: nothing more; the game plays on.
 */
export type ArrivalStep = "dawn" | "name" | "wake" | "offer" | "meal" | "fed" | "done";

/** Seconds: black, then the picture fading up over this long. */
export const BLACK = 0.5;
export const FADE = 1.8;
/** When the camera leaves the whole place for the fly, and how long its move takes to settle enough for the card. */
export const FIND_AT = 3.3;
export const NAME_AT = 7;
/** A press during the opening shot cuts it short: the card comes this soon after. */
const SKIP_TO = 0.5;
/** After the brain is awake, a moment for the camera to come down to the fly before the Ring opens. */
export const OFFER_AFTER = 1.6;
/** Food in hand and nothing eaten this long after the last drop: the button shows at the hand again. */
export const REMIND_AFTER = 10;
/** Food down and nothing eaten this long after the last drop: the arrival steps aside, and the first meal's print comes whenever the fly does eat. A fly may only taste, or wander off. */
export const MEAL_PATIENCE = 40;

export class Arrival {
  step: ArrivalStep = "dawn";
  /** Seconds since the launch. */
  time = 0;
  /** Seconds in the current step. */
  inStep = 0;
  /** Seconds since food was last dropped (Infinity: never). */
  sinceDrop = Infinity;
  /** Waiting for the brain, the player went into Play to look round. */
  exploring = false;

  /** How black the picture is, 0 to 1. */
  get veil() {
    if (this.time <= BLACK) return 1;
    const k = Math.min(1, (this.time - BLACK) / FADE);
    // Eased at both ends, as the light comes up.
    return 1 - k * k * (3 - 2 * k);
  }

  /** The camera holds the whole place, before it goes to find the fly. */
  get wide() {
    return this.step === "dawn" && this.time < FIND_AT;
  }

  /** Before Play: the opening shot, the name card and the wait for the brain, filmed by the cameraman, without the HUD. */
  get filming() {
    return this.step === "dawn" || this.step === "name" || (this.step === "wake" && !this.exploring);
  }

  /** The fly has had its food a good while and not eaten: the player is not kept in the arrival for it. */
  get spent() {
    return this.step === "meal" && this.sinceDrop !== Infinity && this.sinceDrop > MEAL_PATIENCE;
  }

  /** The button that drops what's in hand is shown at the hand: as the Ring closes, and again if a while passes with nothing eaten. */
  get remind() {
    return this.step === "meal" && (this.sinceDrop === Infinity || this.sinceDrop > REMIND_AFTER);
  }

  #go(step: ArrivalStep) {
    this.step = step;
    this.inStep = 0;
  }

  /** Moves on by `dt` s. `awake`: the brain is running. Returns true on the frame the name card should open. */
  update(dt: number, awake: boolean): boolean {
    this.time += dt;
    this.inStep += dt;
    if (this.sinceDrop !== Infinity) this.sinceDrop += dt;
    if (this.step === "dawn" && this.time >= NAME_AT) {
      this.#go("name");
      return true;
    }
    if (this.step === "wake" && awake) this.#go("offer");
    return false;
  }

  /** Any press in the opening shot: on to the card, sooner. */
  hurry() {
    if (this.step !== "dawn") return;
    this.time = Math.max(this.time, FIND_AT, NAME_AT - SKIP_TO);
  }

  /** A press while waiting for the brain: into Play, without it. */
  explore() {
    if (this.step === "wake") this.exploring = true;
  }

  /** The name is kept (as suggested, or typed). */
  named(awake: boolean) {
    if (this.step === "name") this.#go(awake ? "offer" : "wake");
  }

  /** The Ring has done its part, whatever was taken: the meal is the fly's. */
  offered() {
    if (this.step === "offer") this.#go("meal");
  }

  /** Food landed from the hand. */
  dropped() {
    this.sinceDrop = 0;
    if (this.step === "offer") this.#go("meal");
  }

  /** The notebook granted its first meal: a real one, from the fly's own bite. */
  ate() {
    if (this.step === "offer" || this.step === "meal") this.#go("fed");
  }

  /** The first entry has been shown and the way to it has glowed. */
  finish() {
    this.#go("done");
  }
}
