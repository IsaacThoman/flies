import { REGIONS } from "@fly/brain";
import { SOMA_GROUPS } from "@fly/fly";
import { structureRate } from "./structures.ts";

/** Only the followed fly runs on this clock. Camera travel and input always
 * use elapsed time, including while a finger steadies the specimen. */
export class FocusTime {
  paused = false;
  quarter = false;
  rate = 1;
  readonly #regions = new Float32Array(REGIONS.length);
  readonly #groups: Record<string, number> = {};

  step(active: boolean, held: boolean) {
    if (!active) this.paused = this.quarter = false;
    this.rate = this.paused || (active && held) ? 0 : this.quarter ? 0.25 : 1;
    return this.rate;
  }

  /** A worker reply can arrive after pausing. Keep the readings that went
   * with the displayed pose, including structures we haven't selected yet. */
  sample(regions: Float32Array, groups?: Readonly<Record<string, number>>) {
    if (!this.rate) return;
    this.#regions.set(regions);
    for (let i = 0; i < SOMA_GROUPS.length; i++) {
      const key = SOMA_GROUPS[i].rate;
      this.#groups[key] = groups?.[key] ?? -1;
    }
  }

  hz(part: number) {
    return structureRate(part, this.#regions, this.#groups);
  }
}
