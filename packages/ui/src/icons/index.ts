import { actions } from "./actions.ts";
import { activities, needs } from "./activity.ts";
import { controls } from "./controls.ts";
import { foods } from "./food.ts";
import { homeTiles, settings } from "./home.ts";
import { blockReasons, blueprints, pieces } from "./kit.ts";
import { chapters, entries, stamps } from "./notebook.ts";
import { places } from "./places.ts";
import { breezes, framing, ring } from "./ring.ts";
import type { Ctx, Painter } from "./shapes.ts";
import { times, weather } from "./sky.ts";
import { views } from "./views.ts";

const groups = {
  Ring: ring,
  Food: foods,
  Breeze: breezes,
  Time: times,
  Weather: weather,
  Framing: framing,
  Views: views,
  Pieces: pieces,
  Blueprints: blueprints,
  "Build refusals": blockReasons,
  Needs: needs,
  Activities: activities,
  Chapters: chapters,
  Entries: entries,
  Places: places,
  Stamps: stamps,
  Home: homeTiles,
  Settings: settings,
  Actions: actions,
  Controls: controls,
} as const satisfies Record<string, Readonly<Record<string, Painter>>>;

export const ICON_IDS = Object.freeze([
  "slot-food", "slot-feather", "slot-finger", "slot-breeze", "slot-ball", "slot-camera",
  "slot-build", "slot-sky",

  "food-sugar", "food-honey", "food-water", "food-berry", "food-coffee", "food-laced", "food-jam",
  "food-banana", "food-orange", "food-strawberry", "food-lemonade", "food-scent-drops", "food-ketchup", "food-vinegar", "food-soda", "food-clear",

  "breeze-gentle", "breeze-strong",

  "time-now", "time-morning", "time-noon", "time-golden", "time-dusk", "time-night",

  "weather-now", "weather-clear", "weather-overcast", "weather-mist", "weather-rain",
  "weather-heavy-rain", "weather-storm", "weather-snow", "weather-sleet",

  "frame-close", "frame-follow", "frame-wide", "frame-whole",

  "view-eyes", "view-inside", "view-why",

  "piece-dish-blue", "piece-dish-yellow", "piece-tile-blue", "piece-tile-yellow",
  "piece-tile-red", "piece-crumb", "piece-twig", "piece-leaf", "piece-ramp", "piece-wall",

  "blueprint-path", "blueprint-garden", "blueprint-maze", "blueprint-feeding-station",

  "blocked-fly", "blocked-food", "blocked-slope", "blocked-edge", "blocked-full", "blocked-overlap",

  "need-hungry", "need-thirsty", "need-crop", "need-sleepy", "need-awake",

  "act-resting", "act-sleeping", "act-walking", "act-backing", "act-turning", "act-grooming",
  "act-feeding", "act-tasting", "act-singing", "act-flying", "act-falling", "act-waiting",

  "chapter-meals", "chapter-feet", "chapter-air", "chapter-resting", "chapter-weather",
  "chapter-hand", "chapter-together", "chapter-places", "chapter-memories",

  "entry-steps", "entry-climb", "entry-edge", "entry-takeoff", "entry-wings", "entry-perch",
  "entry-ledge", "entry-groom", "entry-wake", "entry-shadow", "entry-bubble", "entry-flies",
  "entry-peach", "entry-grapes", "entry-juice-ring", "entry-plum", "entry-fig", "entry-tomato", "entry-agar",
  "entry-grains", "entry-bar", "entry-tart", "entry-syrup", "entry-mints", "entry-spill",
  "entry-peach-perch", "entry-saucer", "entry-glass", "entry-trowel", "entry-forceps", "entry-menu",
  "entry-meal-together", "entry-bump", "entry-ride", "entry-forward", "entry-backward", "entry-sleep-rain",
  "entry-memory", "entry-unseen",

  "place-picnic", "place-windowsill", "place-lab", "place-greenhouse", "place-restaurant",
  "place-kitchen", "place-envelope", "place-house",

  "stamp-first", "stamp-ten", "stamp-twenty-five", "stamp-fifty", "stamp-chapter", "stamp-place",
  "stamp-today",

  "home-fly", "home-notebook", "home-album", "home-places", "home-lessons", "home-visit",
  "home-watch", "home-settings",

  "settings-screensaver", "settings-display", "settings-controls", "settings-about",

  "back", "home", "undo", "redo", "rotate", "bin", "close", "check", "plus", "minus", "lock", "star",
  "star-empty", "chevron-left", "chevron-right", "chevron-up", "chevron-down", "sparkle",
  "clock-away", "share", "save", "pencil",

  "remote", "remote-click", "remote-hold-up", "remote-swipe", "remote-back", "remote-play-pause", "remote-up",
  "remote-down", "remote-left", "remote-right", "pad-a", "pad-b", "pad-x", "pad-y", "pad-dpad",
  "pad-stick-left", "pad-stick-right", "pad-trigger", "key-enter", "key-escape", "key-tab",
  "key-space", "key-arrows", "mouse", "remote-press", "mouse-click", "tap", "touch",
] as const);
export type IconId = (typeof ICON_IDS)[number];

const painters = new Map<string, Painter>();
const gallery: Record<string, readonly IconId[]> = {};
for (const [name, group] of Object.entries(groups)) {
  const ids = Object.keys(group) as IconId[];
  gallery[name] = Object.freeze(ids);
  for (const [id, draw] of Object.entries(group)) painters.set(id, draw);
}

export const ICON_GROUPS: Readonly<Record<string, readonly IconId[]>> = Object.freeze(gallery);

export const isIconId = (s: string): s is IconId => painters.has(s);

/** Draws icon `id` centred in the square 0..size × 0..size of the current transform. */
export function drawIcon(g: Ctx, id: IconId, size: number): void {
  if (!Number.isFinite(size) || size <= 0) return;
  g.save();
  try {
    g.scale(size / 100, size / 100);
    g.lineCap = "round";
    g.lineJoin = "round";
    painters.get(id)?.(g);
  } finally {
    g.restore();
  }
}
