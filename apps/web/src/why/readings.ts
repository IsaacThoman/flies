import { REGIONS } from "@fly/brain";
import { STRUCTURES } from "../nerves/structures.ts";
import { NERVE_PARTS, SOMA_GROUPS } from "@fly/fly";
import { ACTION_NAME, bodyWings, inputName } from "./marks.ts";
import { REGION_ROSE } from "./pick.ts";
import type { Why } from "./pick.ts";
import { ACTIONS, AT, FLIGHT } from "./recorder.ts";
import type { Clip } from "./recorder.ts";
import { COMMANDS, ROSE, SENSES } from "./signals.ts";

type Label = { label: string; role: string; ink: "input" | "between" | "output" };
export type Level = Label & { field: number; full: number } & ({ kind: "signal" } | { kind: "rate"; name: string });
export type Span = Label & ({ kind: "tool"; tool: number } | { kind: "action"; mask: number });
export type Row = Level | Span;

function regionName(id: string) {
  if (id === "antenna-smell") return "Smell";
  if (id.startsWith("johnston")) return "Antenna";
  if (id === "head-bristles") return "Bristles";
  if (id === "mouthparts") return "Mouth";
  if (id === "leg-sensory") return "Legs";
  if (id === "proprioceptors") return "Motion";
  if (id === "bristles" || id.endsWith("-sensory")) return "Touch";
  return id.endsWith("-right") ? "Right eye" : "Left eye";
}

function incoming(field: number): Level | null {
  if (field < 0) return null;
  const region = field < AT.rates ? REGIONS[field] : null;
  const label = region ? regionName(region.id) : SENSES[field - AT.senses][1];
  return { kind: "signal", role: "Sense", ink: "input", label, field, full: region?.fullHz ?? 1 };
}

/** Cue the last use of this tool, even if another use is visible earlier.
 * A held tool may have no onset in view. In that case use the recorded
 * rise on the blue row, or the action itself if the row stayed flat. */
function cueSample(clip: Clip, why: Why, signal: Level | null) {
  const { action, input, from, onset } = why;
  if (onset < 0) return from;
  if (!action) return onset;
  if (input > 0 || (input < 0 && signal?.field === AT.senses - 1 - input)) {
    for (let i = onset; i >= from; i--) {
      if (clip.at(i, AT.input) === input && (!i || clip.at(i - 1, AT.input) !== input)) return i;
    }
  }
  if (signal) {
    const threshold = signal.field < AT.rates ? REGION_ROSE : ROSE;
    let low = Infinity;
    for (let i = from; i < onset; i++) {
      const v = Math.min(1, clip.at(i, signal.field) / signal.full);
      low = Math.min(low, v);
      if (v - low >= threshold) return i;
    }
  }
  return onset;
}

/** A fall can engage the wing reflex without ever firing a jump. */
export function outputAt(clip: Clip, i: number, mask: number) {
  const bits = clip.at(i, AT.actions);
  if (!(bits & mask)) return 0;
  return (mask & FLIGHT) && bodyWings(bits, clip.at(i, AT.reflex), clip.at(i, AT.wingDrive)) ? 2 : 1;
}

export function readings(clip: Clip, why: Why, part = -1) {
  const structure = STRUCTURES[part];
  const rows: Row[] = [];
  const { action, input, from, to } = why;
  const title = action ? ACTION_NAME[action] : "Rewind";
  const summary: string[] = [];
  let hatched = false;
  if (input > 0) {
    rows.push({ kind: "tool", role: "Tool", ink: "input", label: inputName(input), tool: input });
    let face = 0, back = 0;
    for (let i = from; i < to; i++) if (clip.at(i, AT.input) === input) {
      face = Math.max(face, clip.at(i, AT.face));
      back = Math.max(back, clip.at(i, AT.back));
    }
    summary.push("Tool, " + inputName(input, face, back));
  }
  const incomingRow = incoming(why.signal);
  if (incomingRow && incomingRow.field !== structure?.region) {
    rows.push(incomingRow);
    summary.push(incomingRow.role + ", " + incomingRow.label);
  }
  if (structure) {
    const { region, group, pool, label } = structure;
    if (region >= 0 || group >= 0) {
      const field = region >= 0 ? AT.regions + region : AT.rates + group;
      const full = (region >= 0 ? REGIONS[region] : SOMA_GROUPS[group]).fullHz;
      const role = NERVE_PARTS[part].role;
      const name = pool ? label + ", average for " + pool.toLowerCase() : label;
      rows.push({ kind: "rate", name, label: pool || "Average", role: "Focus", field, full,
        ink: role === "sensory" ? "input" : role === "motor" ? "output" : "between" });
      summary.push(name);
    } else summary.push(label + ", anatomy only");
  } else for (const group of why.groups) {
    const { role, rate, fullHz, neurons } = SOMA_GROUPS[group];
    const field = AT.rates + group;
    let peak = -1;
    for (let i = from; i < to; i++) peak = Math.max(peak, clip.at(i, field));
    if (peak < 0) continue;
    const label = rate === "flight" ? "Flight" : rate.replace(" left", " L").replace(" right", " R");
    const motor = role === "motor";
    const name = (rate === "flight" ? "Flight" : rate) + (motor ? " motor" : "") + (neurons.length === 1 ? " neuron" : " neurons");
    const cue = rate === "flight" && action === "takeoff" ? "Motor" : neurons.length === 1 ? "Neuron" : "Neurons";
    rows.push({ kind: "rate", role: cue, ink: motor ? "output" : "between", label, name, field, full: fullHz });
    const hz = Math.round(peak);
    summary.push(hz ? name + " fired at up to " + hz + " hertz" : name + ", " + (peak > 0 ? "under 1" : "0") + " hertz");
  }
  if (action) {
    const mask = 1 << ACTIONS.indexOf(action) | (action === "takeoff" ? FLIGHT : 0);
    rows.push({ kind: "action", role: "Action", ink: "output", label: COMMANDS[action].label, mask });
    summary.push(title);
    for (let i = from; i < to; i++) if (outputAt(clip, i, mask) === 2) hatched = true;
    if (hatched) summary.push("Wings held by the body");
  }
  if (!summary.length) summary.push(clip.length ? "No recent events" : "No recording yet");
  return { rows, title: structure?.label ?? title, part, hatched, cue: cueSample(clip, why, incomingRow), summary: summary.join(". ") + "." };
}

export type Readings = ReturnType<typeof readings>;
