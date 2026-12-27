import type { BrainSenses } from "@fly/brain";
import type { COMMAND_ORDER } from "@fly/contracts";

/** What goes in, each as the body sends it, and the light as the mean over every facet; "grounded" is 1 or 0; hunger and thirst, internal state, 1 when left out; touch, the most any part of it is touched; the legs, the faster side's; smell, the strongest odorant at either antenna. */
export const SENSES = [
  ["loomLeft", "Loom L"],
  ["loomRight", "Loom R"],
  ["touch", "Touch"],
  ["bumpLeft", "Antenna L"],
  ["bumpRight", "Antenna R"],
  ["wind", "Wind"],
  ["sweet", "Sweet"],
  ["bitter", "Bitter"],
  ["water", "Water"],
  ["smell", "Smell"],
  ["grounded", "On legs"],
  ["maleTaste", "Male taste"],
  ["wingbeat", "Wingbeat"],
  ["legs", "Legs"],
  ["light", "Light"],
  ["hunger", "Hunger"],
  ["thirst", "Thirst"],
] as const;

/** Commands and the measured groups each action reads from. Only a real
 * jump gets the escape pathway. A fall can engage the wings on its own. */
export const ACTIONS = ["takeoff", "feed", "back", "groom", "sing", "turnLeft", "turnRight", "walk", "flight"] as const;
export type Action = (typeof ACTIONS)[number];
type CommandKey = (typeof COMMAND_ORDER)[number];
export const COMMANDS: Readonly<Record<Action, { label: string; commands: readonly CommandKey[]; rates: readonly string[] }>> = {
  takeoff: { label: "Take-off", commands: ["escape", "wings"], rates: ["DNp01", "flight"] },
  feed: { label: "Feed", commands: ["feed"], rates: ["MN9"] },
  back: { label: "Back up", commands: ["back"], rates: ["MDN"] },
  groom: { label: "Groom", commands: ["groom"], rates: ["DNg12"] },
  sing: { label: "Sing", commands: ["sing"], rates: ["pIP10"] },
  turnLeft: { label: "Turn left", commands: ["turn"], rates: ["DNa02 left"] },
  turnRight: { label: "Turn right", commands: ["turn"], rates: ["DNa02 right"] },
  walk: { label: "Walk", commands: ["walk"], rates: ["DNg100"] },
  flight: { label: "Wings", commands: ["wings"], rates: ["flight"] },
};

/** How bright the world is to its eyes: the mean over every facet, 0 with them shut. */
export function meanLight(light: BrainSenses["light"]) {
  if (!light) return 0;
  let sum = 0;
  for (let i = 0; i < light.left.length; i++) sum += light.left[i];
  for (let i = 0; i < light.right.length; i++) sum += light.right[i];
  const n = light.left.length + light.right.length;
  return n > 0 ? sum / n : 0;
}

/** The strongest odorant at either antenna. */
export function smellOf(sensed: BrainSenses) {
  const odor = sensed.odor;
  if (!odor) return 0;
  let most = 0;
  for (let k = 0; k < odor.left.length; k++) most = Math.max(most, odor.left[k]);
  for (let k = 0; k < odor.right.length; k++) most = Math.max(most, odor.right[k]);
  return most;
}

/** Keep tool uses distinct from sensations, even when one follows the other immediately. */
export const TOOL = { sugar: 1, bitter: 2, feather: 3, air: 4, ball: 5 } as const;
export type TraceTool = 0 | (typeof TOOL)[keyof typeof TOOL];
export const ROSE = 0.1;
const RELEASE = 0.05;
export const EXTERNAL = SENSES.flatMap(([key], i) =>
  key === "grounded" || key === "wingbeat" || key === "legs" || key === "light" || key === "hunger" || key === "thirst" ? [] : [i],
);

/**
 * The strongest external sense that rose by a tenth and hasn't fallen below
 * five percent. A steady background smell at launch has no observed onset.
 * Track all the senses, including while a tool owns the lane, so releasing it
 * cannot make a steady signal look like a new rise.
 */
export class SenseGate {
  readonly #low = new Float32Array(SENSES.length).fill(1);
  #active = 0;

  get bytes() { return this.#low.byteLength; }

  update(sample: Float32Array, first: number) {
    let best = 0, strength = 0;
    let active = this.#active;
    const low = this.#low;
    for (let j = 0; j < EXTERNAL.length; j++) {
      const i = EXTERNAL[j], v = sample[first + i], bit = 1 << i;
      if (active & bit) {
        if (v < RELEASE) {
          active &= ~bit;
          low[i] = v;
          continue;
        }
      } else {
        if (v < low[i]) low[i] = v;
        if (v - low[i] < ROSE - 1e-7) continue;
        active |= bit;
      }
      if (v > strength) {
        best = -i - 1;
        strength = v;
      }
    }
    this.#active = active;
    return best;
  }
}
