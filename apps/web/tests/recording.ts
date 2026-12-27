import { REGIONS } from "@fly/brain";
import type { BrainSenses, BrainState } from "@fly/brain";
import { createIntent } from "@fly/body";
import type { Intent } from "@fly/body";
import type { Recorded, Recorder } from "../src/why/recorder.ts";
import type { TraceTool } from "../src/why/signals.ts";

export const DT = 1 / 60;

/** A fly to record: its brain's answer, what it feels and what its body does, all set by hand. */
export function fly() {
  const regionRates = new Float32Array(REGIONS.length);
  const state: BrainState = { command: { walk: 0, turn: 0, back: 0, escape: 0, wings: 0, groom: 0, feed: 0, sing: 0, lean: 0 }, stats: { simMs: 0, wallMs: 0, spikes: 0, active: 0, rates: {} } };
  const sensed: BrainSenses = { loomLeft: 0, loomRight: 0, touch: 0, bumpLeft: 0, bumpRight: 0, wind: 0, sweet: 0, bitter: 0, water: 0, grounded: true, maleTaste: 0, wingbeat: 0, hunger: 0.5 };
  const intent: Intent = { ...createIntent(), live: true };
  return { regionRates, state, sensed, intent, onFeet: true, jumped: false };
}

/** Records `seconds` of `f` as it is, a frame at a time. */
export function run(recorder: Recorder, f: Recorded, seconds: number, tool: TraceTool = 0) {
  for (let t = 0; t < seconds - 1e-9; t += DT) {
    recorder.record(DT, f, tool);
    f.jumped = false;
  }
}
