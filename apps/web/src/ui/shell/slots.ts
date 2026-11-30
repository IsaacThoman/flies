// The Ring's eight slots and the kinds in each (docs/design.md, "The Ring"),
// as the hand's tools (tools/hands.ts) do them: a slot is a tool and the
// kinds of it the player can hold now. A kind the notebook hasn't unlocked
// yet is left out, not shown greyed: the Ring holds only what can be used.

import type { IconId } from "@fly/ui";
import { isScentDrop } from "@fly/world";
import { UNLOCKS } from "../../notebook/notebook.ts";
import { TOOLS } from "../../tools/hands.ts";
import type { ToolId } from "../../tools/hands.ts";
import { STRINGS } from "../strings.ts";

export type SlotId = keyof typeof STRINGS.ring;

/** A kind in a slot: a tool, and which of its kinds (its variant). */
export type Kind = { readonly tool: number; readonly variant: number; readonly icon: IconId; readonly label: string; readonly photo?: true };

export type Slot = {
  readonly id: SlotId;
  readonly icon: IconId;
  /** The tool its kinds belong to, and further tools whose kinds it also carries (the camera's ways of looking). */
  readonly tools: readonly ToolId[];
  /** Only these of a tool's kinds, if given. */
  readonly only?: Readonly<Partial<Record<ToolId, readonly string[]>>>;
};

/** Clockwise from the top, as they sit round the hand. */
export const SLOTS: readonly Slot[] = [
  { id: "food", icon: "slot-food", tools: ["feed"] },
  { id: "feather", icon: "slot-feather", tools: ["feather"] },
  { id: "finger", icon: "slot-finger", tools: ["finger"] },
  { id: "breeze", icon: "slot-breeze", tools: ["blow"] },
  { id: "ball", icon: "slot-ball", tools: ["swoop"] },
  // A picture, and the other ways of looking that aren't a framing: through its eyes, inside it, its last seconds again.
  { id: "camera", icon: "slot-camera", tools: ["view"], only: { view: ["follow", "eyes", "inside", "why"] } },
  { id: "build", icon: "slot-build", tools: ["build"] },
  { id: "sky", icon: "slot-sky", tools: ["sky"] },
];

/** The framings Down steps through, nearest first. */
export const FRAMINGS = ["close", "follow", "wide", "table"] as const;

/** Every kind some unlock gives: until it is unlocked, it isn't in the Ring. */
const GATED: ReadonlySet<string> = new Set(UNLOCKS.flatMap((u) => u.ids));

const ICONS: Readonly<Record<string, IconId>> = {
  "feed:sugar": "food-sugar",
  "feed:honey": "food-honey",
  "feed:berry": "food-berry",
  "feed:water": "food-water",
  "feed:coffee": "food-coffee",
  "feed:laced": "food-laced",
  "feed:jam": "food-jam",
  "feed:banana": "food-banana",
  "feed:clear": "food-clear",
  "finger:fingertip": "slot-finger",
  "feather:feather": "slot-feather",
  "blow:gentle": "breeze-gentle",
  "blow:strong": "breeze-strong",
  "swoop:ball": "slot-ball",
  "build:dish-blue": "piece-dish-blue",
  "build:dish-yellow": "piece-dish-yellow",
  "build:tile-blue": "piece-tile-blue",
  "build:tile-yellow": "piece-tile-yellow",
  "build:tile-red": "piece-tile-red",
  "build:crumb": "piece-crumb",
  "build:twig": "piece-twig",
  "build:leaf": "piece-leaf",
  "build:ramp": "piece-ramp",
  "build:wall": "piece-wall",
  "build:turn": "rotate",
  "build:remove": "bin",
  "build:clear": "close",
  "sky:clock": "time-now",
  "sky:morning": "time-morning",
  "sky:noon": "time-noon",
  "sky:golden": "time-golden",
  "sky:dusk": "time-dusk",
  "sky:night": "time-night",
  "view:eyes": "view-eyes",
  "view:inside": "view-inside",
  "view:why": "view-why",
  "view:close": "frame-close",
  "view:follow": "frame-follow",
  "view:wide": "frame-wide",
  "view:table": "frame-whole",
};

const WEATHER_ICONS: Readonly<Record<string, IconId>> = {
  now: "weather-now",
  clear: "weather-clear",
  overcast: "weather-overcast",
  mist: "weather-mist",
  rain: "weather-rain",
  heavyRain: "weather-heavy-rain",
  storm: "weather-storm",
  snow: "weather-snow",
  sleet: "weather-sleet",
};

/** A tool's kind's icon. */
export const kindIcon = (tool: ToolId, variant: string): IconId => ICONS[`${tool}:${variant}`] ?? (tool === "feed" && isScentDrop(variant) ? "food-scent-drops" : "sparkle");
/** The Sky's weather's icon. */
export const weatherIcon = (weather: string): IconId => WEATHER_ICONS[weather] ?? "weather-now";
export const framingIcon = (view: string): IconId => ICONS[`view:${view}`] ?? "frame-follow";

/** The kinds a slot holds now, `unlocked` saying which gated ones the notebook has given. */
export function kindsOf(slot: Slot, unlocked: (id: string) => boolean): Kind[] {
  const kinds: Kind[] = [];
  for (const id of slot.tools) {
    const tool = TOOLS.findIndex((t) => t.id === id);
    if (tool < 0) continue;
    const only = slot.only?.[id];
    TOOLS[tool].variants.forEach((v, variant) => {
      if (only && !only.includes(v.id)) return;
      // A kind is unlocked by its own id, or by a family's (the scent drops all come at once).
      const key = (v as { unlock?: string }).unlock ?? v.id;
      if (GATED.has(key) && !unlocked(key)) return;
      if (slot.id === "camera" && v.id === "follow") kinds.push({ tool, variant, icon: "slot-camera", label: STRINGS.photo.mode, photo: true });
      else kinds.push({ tool, variant, icon: kindIcon(id, v.id), label: v.label });
    });
  }
  return kinds;
}

/** The slot a tool is held in, or -1 for Place. Camera keeps its carousel at every framing. */
export function slotOf(tool: ToolId): number {
  return SLOTS.findIndex((s) => s.tools.includes(tool));
}
