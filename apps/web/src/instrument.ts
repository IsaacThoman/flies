// The stop number is also a continuous position. Keeping the intended stop
// separately lets a second press reverse a move from wherever it got to.

import { acceptsPress } from "./input.ts";
import type { Press } from "./input.ts";
import type { PlaceId } from "./places/catalog.ts";

export const STOPS = ["Shelf", "Place", "Fly", "Inside", "Brain", "Eyes"] as const;
export const BRAIN = 4;
export const EYES = 5;
export const IDLE_SECONDS = 8;

export type Edition = "web" | "full" | "tv" | "rooms";
const ALL_PLACES: readonly PlaceId[] = ["lab", "picnic", "windowsill", "restaurant"];
const ROOM_PLACES: readonly PlaceId[] = ["picnic", "windowsill", "lab", "greenhouse", "kitchen", "restaurant"];
const TV_PLACES = ALL_PLACES.slice(0, -1);
const WEB_PLACES = ALL_PLACES.slice(0, 1);

export function availablePlaces(edition: Edition): readonly PlaceId[] {
  if (edition === "rooms") return ROOM_PLACES;
  if (edition === "web") return WEB_PLACES;
  if (edition === "tv") return TV_PLACES;
  return ALL_PLACES;
}

/** Swipes already move the hand or playhead. Only directions repeat.
 * A held centre press continues through Remote.held. */
export function playAction(press: Press, replaying: boolean) {
  if (!acceptsPress(press, true)) return null;
  const { button, repeat } = press;
  switch (button) {
    case "left": return replaying ? "previousEvent" : "previousTool";
    case "right": return replaying ? "nextEvent" : "nextTool";
    case "up": return replaying ? null : "deeper";
    case "down": return replaying ? null : "farther";
    case "select": return repeat ? null : replaying ? "togglePlayback" : "use";
    case "playPause": return repeat ? null : replaying ? "closeRewind" : "openRewind";
    case "back": return repeat ? null : "back";
  }
}

export class Depth {
  value = 2;
  target = 2;
  #from = 2;
  #elapsed = 0;
  #duration = 0;
  #fade = false;
  #fromLens = 0;
  #toLens = 0;
  opacity = 1;

  /** A direct move to Eyes passes the Brain tick without zooming in.
   * On a reversal ease from the actual lens, wherever the thumb got to. */
  get lens() {
    if (this.value === this.target || this.#fromLens === this.#toLens) return this.#toLens;
    const start = Math.max(3, this.#from);
    const span = Math.max(3, this.target) - start;
    if (!span) return 0;
    const t = (Math.max(3, this.value) - start) / span;
    return this.#fromLens + (this.#toLens - this.#fromLens) * t;
  }

  step(direction: -1 | 1) {
    // From between stops the next press catches the next tick in that direction.
    return direction < 0 ? Math.ceil(this.target) - 1 : Math.floor(this.target) + 1;
  }

  set(depth: number, immediate: boolean, reduceMotion: boolean, fallback: boolean) {
    if (!Number.isFinite(depth)) return;
    depth = Math.max(1, Math.min(EYES, depth));
    if (depth === this.target && !immediate) return;
    this.#fromLens = this.lens;
    this.#toLens = depth > BRAIN ? this.#fromLens : Math.max(0, depth - 3);
    // At Eyes the lens is fully folded away. Unfold only as far as
    // the chosen stop, even when coming back by a different route.
    if (this.value === EYES) this.#fromLens = this.#toLens;
    this.target = depth;
    this.#from = this.value;
    this.#elapsed = 0;
    this.opacity = 1;
    const distance = Math.abs(depth - this.#from);
    if (immediate || distance === 0) {
      this.value = depth;
      this.#duration = 0;
      return;
    }

    const toEyes = Math.max(this.value, depth) > BRAIN;
    this.#fade = reduceMotion;
    this.#duration = this.#fade || (toEyes && fallback) ? 0.2 :
      toEyes ? 0.9 : Math.min(0.65, 0.22 + distance * 0.23);
  }

  update(dt: number) {
    if (this.#duration === 0) return;
    this.#elapsed += Math.max(0, dt);
    const t = Math.min(1, this.#elapsed / this.#duration);
    if (t >= 1) {
      this.value = this.target;
      this.#duration = 0;
      this.opacity = 1;
    } else if (this.#fade) {
      this.opacity = Math.abs(1 - 2 * t);
      if (t >= 0.5) this.value = this.target;
    } else {
      this.value = this.#from + (this.target - this.#from) * t * t * (3 - 2 * t);
    }
  }
}
