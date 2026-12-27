// Which recorded action Rewind plays back, which neurons its command is read
// from, and what came in during the run-up to it. All of it is read off the
// recording: the action is when the body began doing something with a command
// (recorder.ts), its neurons are the ones the brain package reads that command
// from (packages/brain/README.md, Commands), a sense is shown only if its
// input, as the body sent it, went up just before, and so is a region where
// senses come in (the eyes' pathway as far as the visual projection neurons,
// the antennae, the bristles, the taste organs, the legs' and wings' sensors)
// whose glow went up. With its eyes open the fly sees a loom through them, not
// through the Loom bars, so the eyes' regions are what show it. Nothing says
// what came in caused it; the player sees what came before and what fired.

import { REGIONS } from "@fly/brain";
import { SOMA_GROUPS } from "@fly/fly";
import { COMMAND_ORDER } from "@fly/contracts";
import { COMMANDS, EXTERNAL, ROSE, SENSES, TOOL } from "./signals.ts";
import { JOIN } from "./marks.ts";
import { ACTIONS, AT, FLIGHT, SAMPLE_HZ } from "./recorder.ts";
import type { Action, Clip } from "./recorder.ts";

export { COMMANDS as DRIVEN_BY };

/** Seconds shown before the action began, and after. */
export const BEFORE = 1;
export const AFTER = 2;
/** At most this many senses, and regions, are picked out. */
export const MOST_SENSES = 3;
/**
 * The senses that can be picked out: not the light, the mean over every facet,
 * which a loom at one eye hardly moves (the eyes' regions show what they saw,
 * side by side), nor hunger and thirst, which are internal state and move over
 * minutes.
 */
const PICKED_SENSES = SENSES.map(([key]) => key !== "light" && key !== "hunger" && key !== "thirst");
/**
 * Where senses come in: a region counts if its glow (rate over its full scale)
 * rose by REGION_ROSE. At rest with its eyes open the eyes' regions wander by
 * up to about 0.13 in a second and a half; a ball looming at one eye raises
 * that side's lamina, medulla or lobula by 0.2 to 0.45 before it takes off.
 */
const VISUAL = ["retina", "lamina", "medulla", "lobula", "lobula-plate", "optic-other", "visual-projection"]
  .flatMap((id) => [`${id}-left`, `${id}-right`]);
export const INPUT_REGIONS = VISUAL.concat(["antenna-smell", "johnston-left", "johnston-right", "head-bristles", "mouthparts", "leg-sensory", "thorax-sensory", "abdomen-sensory", "proprioceptors", "bristles"]);
export const REGION_ROSE = 0.15;
const INPUTS = INPUT_REGIONS.map((id) => REGIONS.findIndex((r) => r.id === id)).filter((r) => r >= 0);

// Direct inputs a tool can present in this model. No action is presumed.
const TOOL_SIGNALS: Readonly<Record<number, readonly string[]>> = {
  [TOOL.sugar]: ["sweet", "mouthparts"],
  [TOOL.bitter]: ["sweet", "bitter", "mouthparts"],
  [TOOL.feather]: ["touch", "bristles", "head-bristles", "thorax-sensory", "abdomen-sensory"],
  [TOOL.air]: ["wind", "johnston-left", "johnston-right"],
  [TOOL.ball]: ["loomLeft", "loomRight", ...VISUAL],
};

export type Why = {
  /** The tool in use or the world input picked out in the blue lane. */
  input: number;
  /** The recorded field shown as a sensory curve, or -1 if none was observed. */
  signal: number;
  /** What it did. There may be an input without a response. */
  action: Action | null;
  /** The sample, in the clip, it began at; -1 when it was already under way when the recording began. */
  onset: number;
  /** The samples shown, `from` up to `to`. */
  from: number;
  to: number;
  /** Its neurons, as indices into SOMA_GROUPS, and its commands, into COMMAND_ORDER. */
  groups: number[];
  commands: number[];
  /** The senses that rose before it, into SENSES, and the regions where senses come in, into REGIONS, the most risen first. */
  senses: number[];
  regions: number[];
};

export type Moment = Pick<Why, "action" | "onset" | "input">;

const BIG = (1 << 4) - 1 | FLIGHT;

/**
 * In chronological order. Keep a tool as a separate stop unless the
 * displayed sense rose in the right interval and modality. The recording
 * can show that timing, never whether the tool caused an action.
 */
export function moments(clip: Clip): Moment[] {
  const out: Moment[] = [];
  const last = new Int16Array(ACTIONS.length).fill(-100);
  let previous = 0, lastInput = 0, inputEnd = -100;
  let tool = 0, toolStart = -100, toolEnd = -100;
  const before = BEFORE * SAMPLE_HZ;
  for (let i = 0; i < clip.length; i++) {
    const bits = clip.at(i, AT.actions);
    const input = clip.at(i, AT.input);
    const inStart = input && (input !== lastInput || i - inputEnd >= JOIN);
    if (input) {
      lastInput = input;
      inputEnd = i + 1;
      if (input > 0) {
        if (inStart) toolStart = i;
        tool = input;
        toolEnd = inputEnd;
      }
    }
    // At the left edge a continuing action has no known start. A jump is
    // always a single sample, even if it's the first one in the recording.
    let onsets = i ? bits & ~previous : bits & 1;
    if (previous & 1) onsets &= ~FLIGHT;
    if (bits & BIG) onsets &= BIG;
    previous = bits;
    let action: Action | null = null;
    for (let a = 0; a < ACTIONS.length; a++) {
      const mask = 1 << a;
      if (!(bits & mask)) continue;
      if (!action && onsets & mask && (a === 0 || i - last[a] >= JOIN)) action = ACTIONS[a];
      last[a] = i + 1;
    }
    if (inStart && (!action || input > 0)) out.push({ action: null, onset: i, input });
    if (!action) continue;
    // A drop can land and be tasted after it leaves the tool lane.
    const paired = i - toolEnd < before && matchesTool(clip, tool, toolStart, i);
    const source = paired ? tool : lastInput < 0 && i - inputEnd < before ? lastInput : 0;
    const lastMark = out.at(-1);
    if (lastMark && !lastMark.action && i - lastMark.onset <= before && (lastMark.input === source || lastMark.input < 0)) {
      out.pop();
      const earlier = out.at(-1);
      if (lastMark.input < 0 && earlier && !earlier.action && earlier.input === source && i - earlier.onset <= before) out.pop();
    }
    out.push({ action, onset: i, input: source });
  }
  if (!out.length && previous) {
    for (let a = 0; a < ACTIONS.length; a++) {
      if (previous & (1 << a)) {
        out.push({ action: ACTIONS[a], onset: -1, input: 0 });
        break;
      }
    }
  }
  return out;
}

/** Start at the latest conspicuous response. A later steering correction shouldn't displace it. */
export function openingEvent(events: readonly Moment[]): number {
  let tool = -1, other = -1;
  for (let i = events.length - 1; i >= 0; i--) {
    const { action, input } = events[i];
    if (action === "takeoff" || action === "flight" || action === "feed" || action === "back" || action === "groom") return i;
    if (tool < 0 && input > 0) tool = i;
    if (other < 0 && action) other = i;
  }
  return tool >= 0 ? tool : other >= 0 ? other : events.length - 1;
}

/** How far the recorded signal rose in the visible run-up, as a fraction of its display scale. */
export function rise(clip: Clip, field: number, onset: number, scale = 1, start = 0): number {
  const from = Math.max(start, onset - BEFORE * SAMPLE_HZ);
  let low = Infinity, most = 0;
  for (let i = from; i < onset; i++) {
    const v = Math.min(1, clip.at(i, field) / scale);
    low = Math.min(low, v);
    most = Math.max(most, v - low);
  }
  return most;
}

type Rise = { i: number; rose: number };

/** Use the same external signal for the chart and for matching a tool.
 * Only the selected event needs the ranked lists for inspection. */
function externalSignal(clip: Clip, onset: number, senses?: Rise[], regions?: Rise[]) {
  let field = -1, peak = 0;
  for (let s = 0; s < SENSES.length; s++) {
    const rose = PICKED_SENSES[s] ? rise(clip, AT.senses + s, onset) : 0;
    if (rose < ROSE) continue;
    senses?.push({ i: s, rose });
    if (rose > peak && EXTERNAL.includes(s)) {
      peak = rose;
      field = AT.senses + s;
    }
  }
  for (const r of INPUTS) {
    const { fullHz, id } = REGIONS[r];
    const rose = rise(clip, AT.regions + r, onset, fullHz);
    if (rose < REGION_ROSE) continue;
    regions?.push({ i: r, rose });
    if (rose > peak && id !== "proprioceptors" && id !== "leg-sensory") {
      peak = rose;
      field = AT.regions + r;
    }
  }
  return field;
}

/** Keep the preceding sample as a baseline for contact that
 * starts in the same sample as the tool. A pre-existing plateau won't do. */
function matchesTool(clip: Clip, tool: number, start: number, onset: number) {
  if (start >= onset) return false;
  const field = externalSignal(clip, onset);
  if (field < 0) return false;
  const region = field < AT.rates;
  const key = region ? REGIONS[field].id : SENSES[field - AT.senses][0];
  if (!TOOL_SIGNALS[tool]?.includes(key)) return false;
  const full = region ? REGIONS[field].fullHz : 1;
  return rise(clip, field, onset, full, Math.max(0, start - 1)) >= (region ? REGION_ROSE : ROSE);
}

export function explain(clip: Clip, moment?: Moment): Why {
  if (!moment) {
    const events = moments(clip);
    moment = events[openingEvent(events)];
  }
  const action = moment?.action ?? null, onset = moment?.onset ?? -1, input = moment?.input ?? 0;
  const n = clip.length;
  const span = (BEFORE + AFTER) * SAMPLE_HZ;
  const from = onset >= 0 ? Math.max(0, onset - BEFORE * SAMPLE_HZ) : Math.max(0, n - span);
  const to = onset >= 0 ? Math.min(n, onset + AFTER * SAMPLE_HZ + 1) : n;
  const world = input < 0 ? AT.senses - 1 - input : -1;
  if (!action) return { action, input, signal: world, onset, from, to, groups: [], commands: [], senses: input < 0 ? [-1 - input] : [], regions: [] };
  const driven = COMMANDS[action];
  const senses: Rise[] = [], regions: Rise[] = [];
  let signal = onset >= 0 ? externalSignal(clip, onset, senses, regions) : -1;
  const most = (picked: Rise[]) => picked.sort((a, b) => b.rose - a.rose).slice(0, MOST_SENSES).map((p) => p.i);
  const topSenses = most(senses), topRegions = most(regions);
  // Stepping can light the legs more than a looming ball lights either
  // eye. Show self-motion only in the absence of an external input.
  if (signal < 0) {
    if (world >= 0) signal = world;
    else if (regions.length && (!senses.length || regions[0].rose > senses[0].rose)) signal = AT.regions + regions[0].i;
    else if (senses.length) signal = AT.senses + senses[0].i;
  }
  return {
    action,
    input,
    signal,
    onset,
    from,
    to,
    groups: driven.rates.map((rate) => SOMA_GROUPS.findIndex((g) => g.rate === rate)),
    commands: driven.commands.map((c) => COMMAND_ORDER.indexOf(c)),
    senses: topSenses,
    regions: topRegions,
  };
}
