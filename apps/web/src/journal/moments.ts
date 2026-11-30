// The fly's firsts, for its journal: its first flight, first meal of each
// food, first groom, first time it walked onto something new, first escape,
// first sleep, first visit to each place. Each is read from what its life
// actually did (life.ts, as the day's tally counts it), never inferred about
// how it felt, and each happens once in a fly's life.
//
// Watching costs a few comparisons a frame and allocates nothing until a
// first happens.

import type { Activity } from "../life.ts";

export type MomentKind = "flight" | "meal" | "groom" | "climb" | "escape" | "sleep" | "place" | "notebook";

export type Moment = {
  kind: MomentKind;
  /** Once per key in a fly's life: the kind, and for a meal or a place, of what. */
  key: string;
  /** A word or two for it, where an icon can't say it: the food, the place, what it walked onto. */
  label: string;
};

/** What a first is watched for in: Life, as far as this reads it. */
export type Lived = {
  readonly activity: Activity;
  readonly sweetBite: { readonly name: string } | null;
  readonly walkedOnto: number;
  readonly body: { readonly events: { readonly jumped: boolean } };
  readonly world: { readonly solids: readonly { readonly name: string }[] };
};

/** A flight is wings beating in the air this long (s), not a hop off an edge. */
export const FLIGHT_SECONDS = 1;
/** A groom is this long (s) of it, not a twitch of the legs. */
export const GROOM_SECONDS = 0.5;

/** A meal's key: one first meal for each food, by its name ("sugar" dropped and "sugar" spilt on the table are the same food). */
export const mealKey = (food: string) => `meal:${food.toLowerCase()}`;
export const placeKey = (place: string) => `place:${place}`;

export class Moments {
  /** The keys it has had, from its journal and since. */
  readonly #had: Set<string>;
  readonly #foodKeys = new Map<string, string>();
  #flying = 0;
  #grooming = 0;

  constructor(had: Iterable<string> = []) {
    this.#had = new Set(had);
  }

  has(key: string) {
    return this.#had.has(key);
  }

  /** Once a frame, after the fly's life has stepped `dt`: any firsts it has just had, added to `out`. */
  watch(life: Lived, dt: number, out: Moment[], observe?: (key: string) => void) {
    const { activity, body, sweetBite } = life;
    if (sweetBite) {
      const name = sweetBite.name;
      const key = this.#mealKey(name);
      this.#first("meal", key, this.#had.has(key) ? "" : name.toLowerCase(), out);
      observe?.(key);
    }
    if (body.events.jumped) {
      this.#first("escape", "escape", "", out);
      observe?.("escape");
    }
    this.#flying = activity === "flying" ? this.#flying + dt : 0;
    if (this.#flying >= FLIGHT_SECONDS) {
      this.#first("flight", "flight", "", out);
      observe?.("flight");
    }
    this.#grooming = activity === "grooming" ? this.#grooming + dt : 0;
    if (this.#grooming >= GROOM_SECONDS) {
      this.#first("groom", "groom", "", out);
      observe?.("groom");
    }
    if (activity === "sleeping") {
      this.#first("sleep", "sleep", "", out);
      observe?.("sleep");
    }
    if (life.walkedOnto >= 0) {
      this.#first("climb", "climb", life.world.solids[life.walkedOnto]?.name ?? "", out);
      observe?.("climb");
    }
  }

  /** Repeatable states with a recognizable subject in a single frame. */
  photoKeys(life: Lived): string[] {
    const keys: string[] = [];
    if (life.sweetBite) keys.push(this.#mealKey(life.sweetBite.name));
    if (this.#flying > 0) keys.push("flight");
    if (this.#grooming > 0) keys.push("groom");
    if (life.activity === "sleeping") keys.push("sleep");
    return keys;
  }

  #mealKey(name: string) {
    let key = this.#foodKeys.get(name);
    if (key === undefined) {
      key = mealKey(name);
      this.#foodKeys.set(name, key);
    }
    return key;
  }

  /** The fly is somewhere: the first time, a first visit. */
  arrived(place: string, name: string, out: Moment[]) {
    this.#first("place", placeKey(place), name, out);
    this.#flying = this.#grooming = 0;
  }

  #first(kind: MomentKind, key: string, label: string, out: Moment[]) {
    if (this.#had.has(key)) return;
    this.#had.add(key);
    out.push({ kind, key, label });
  }
}
