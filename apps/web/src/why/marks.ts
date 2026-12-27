// Both views read these marks in sample coordinates. The end of a bar is
// exclusive. A jump is a point in time, and may lead into a bout of flight.
// Falling off a ledge can engage the same wing reflex without a jump.

import { TRAY_TOOLS } from "../tools/hands.ts";
import { FLIGHT, SAMPLE_HZ, isReflexFlight } from "./recorder.ts";
import type { Action, Recorder } from "./recorder.ts";
import { ROSE, SENSES, TOOL } from "./signals.ts";

export const POOL_SIZE = 24;
export const JOIN = 0.15 * SAMPLE_HZ;

const toolNames: string[] = [];
for (const key of TRAY_TOOLS) toolNames[TOOL[key.id]] = key.name;

export const ACTION_NAME: Record<Action, string> = {
  takeoff: "Took off", feed: "Feeding", back: "Backed up", groom: "Grooming", sing: "Singing",
  turnLeft: "Turned left", turnRight: "Turned right", walk: "Walking", flight: "Flying",
};

export function inputName(input: number, face = 0, back = 0) {
  if (input === TOOL.feather && Math.max(face, back) >= ROSE) {
    if (face > back) return "Feather on its face";
    if (back > face) return "Feather on its back";
  }
  if (input > 0) return toolNames[input];
  return input < 0 ? SENSES[-input - 1][1] : "";
}

export function liveAction(bits: number): Action | null {
  if (bits & 1) return "takeoff";
  if (bits & FLIGHT) return "flight";
  if (bits & (1 << 1)) return "feed";
  if (bits & (1 << 2)) return "back";
  if (bits & (1 << 3)) return "groom";
  return bits & (1 << 7) ? "walk" : null;
}

export function bodyWings(bits: number, reflex: number, wingDrive: number): boolean {
  return !(bits & 1) && !!(bits & FLIGHT) && isReflexFlight(reflex, wingDrive);
}

type Bar = {
  /** -1 until taken. A change of wing source splits a bar but keeps the original onset. */
  start: number;
  onset: number;
  end: number;
  open: boolean;
  input: number;
  face: number;
  back: number;
  action: Action | null;
  hatched: boolean;
  /** Space before this mark, for the tool's silhouette or the action's word. */
  gap: number;
  /** The next tool's head takes precedence if two are too close to read. */
  nextTool: number;
};

function unused(): Bar {
  return { start: -1, onset: -1, end: -1, open: false, input: 0, face: 0, back: 0, action: null, hatched: false, gap: 0, nextTool: -1 };
}

/** One lane each way. An event can survive any number of laps of the ring. */
export class LiveEvents {
  readonly bars = Array.from({ length: POOL_SIZE }, unused);
  input: Bar | null = null;
  tool: Bar | null = null;
  output: Bar | null = null;
  latest: Bar | null = null;
  total = 0;
  recycled = 0;
  #source: Recorder | null = null;
  #next = 0;
  readonly #event = { input: 0, actions: 0, face: 0, back: 0, reflex: false };

  sync(source: Recorder) {
    const oldest = source.written - source.length;
    if (source !== this.#source || this.#next < oldest) {
      this.#source = source;
      this.#next = oldest;
      this.input = this.tool = this.output = this.latest = null;
      this.total = this.recycled = 0;
      for (let i = 0; i < this.bars.length; i++) {
        const b = this.bars[i];
        b.open = false;
        b.start = b.end = -1;
      }
    }
    const event = this.#event;
    for (let i = this.#next; i < source.written; i++) {
      source.readEvent(i, event);
      const input = event.input;
      if (input) {
        const b = this.#advance(i, this.input, input, null, false);
        if (input > 0 && this.tool !== b) {
          // Several brief world inputs can fit under one tool silhouette.
          // Keep their bars, but never leave half a hollow head beside it.
          for (let j = 0; j < this.bars.length; j++) {
            const prior = this.bars[j];
            if (prior !== b && prior.input && prior.nextTool < 0) prior.nextTool = i;
          }
          this.tool = b;
        }
        if (input === TOOL.feather) {
          b.face = Math.max(b.face, event.face);
          b.back = Math.max(b.back, event.back);
        }
        this.input = b;
      } else if (this.input) this.input.open = false;

      let action = liveAction(event.actions);
      if (!action) {
        if (this.output) this.output.open = false;
        continue;
      }
      const hatched = action === "flight" && event.reflex;
      if (action === "flight" && this.output?.open && this.output.action === "takeoff") action = "takeoff";
      this.output = this.#advance(i, this.output, 0, action, hatched);
      if (action !== "walk") this.latest = this.output;
    }
    this.#next = source.written;
  }

  #advance(i: number, last: Bar | null, input: number, action: Action | null, hatched: boolean) {
    const gap = last ? i - last.end : Infinity;
    const same = last && gap < JOIN && last.input === input && last.action === action;
    if (same && last.hatched === hatched) {
      last.end = i + 1;
      last.open = true;
      return last;
    }
    if (last) last.open = false;
    const b = this.#oldest();
    if (b === this.latest) this.latest = null;
    if (b === this.tool) this.tool = null;
    if (b === this.input) this.input = null;
    if (b === this.output) this.output = null;
    b.start = i;
    b.onset = same ? last.onset : i;
    b.gap = same ? last.gap : gap;
    b.end = i + 1;
    b.open = true;
    b.input = input;
    b.nextTool = -1;
    b.face = b.back = 0;
    b.action = action;
    b.hatched = hatched;
    this.total++;
    return b;
  }

  #oldest() {
    let oldest = this.bars[0];
    for (let i = 0; i < this.bars.length; i++) {
      const b = this.bars[i];
      if (b.start < 0) return b;
      if (!b.open && (oldest.open || b.end < oldest.end)) oldest = b;
    }
    this.recycled++;
    return oldest;
  }
}
