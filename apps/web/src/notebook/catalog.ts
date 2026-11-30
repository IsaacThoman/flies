// A sighting is an observable outcome. Place and time tags describe where to
// suggest it, and place-specific tags also group entries for place stamps.

import { MEMORY } from "@fly/brain";
import type { PieceKind } from "@fly/world";
import { PLACES } from "../places/catalog.ts";
import type { PlaceId } from "../places/catalog.ts";

export type Chapter = "Meals" | "On its feet" | "In the air" | "Resting" | "Weather & visitors" | "Your hand" | "Together" | "Places" | "Memories";
export type Rarity = "common" | "uncommon" | "rare";
type Detector =
  | { kind: "moment" | "frame" | "memory"; source: string }
  | { kind: "piece"; pieces: readonly PieceKind[]; source: string }
  | { kind: "support"; place: PlaceId; solid: string; source: string };

type Where = {
  readonly places?: readonly PlaceId[];
  readonly stampPlaces?: readonly PlaceId[];
  readonly day?: "day" | "night";
  readonly needs?: string;
  readonly daily?: boolean;
  /** Every fly does it within its first minutes, player or not: kept in the book without a print, never a day's pick, and not counted towards unlocks. */
  readonly quiet?: boolean;
};

export type NotebookEntry = Where & {
  readonly id: string;
  readonly chapter: Chapter;
  readonly icon: string;
  readonly name: string;
  readonly hint: string;
  readonly rarity: Rarity;
  readonly detector: Detector;
};

const PICNIC = ["picnic"] as const;
const KITCHEN = ["kitchen"] as const;
const WINDOWSILL = ["windowsill"] as const;
const GREENHOUSE = ["greenhouse"] as const;
const LAB = ["lab"] as const;
const RESTAURANT = ["restaurant"] as const;
const NEVER_DAILY = { daily: false } as const;
const QUIET = { daily: false, quiet: true } as const;

function meal(food: string, name: string, hint: string, rarity: Rarity, where: Where = {}): NotebookEntry {
  return { id: `meal:${food}`, chapter: "Meals", icon: food.replaceAll(" ", "-"), name, hint, rarity, detector: { kind: "moment", source: "journal/moments.ts · Life sweet bite" }, ...where };
}

function entry(id: string, chapter: Chapter, icon: string, name: string, hint: string, rarity: Rarity, source: string, where: Where = {}, kind: "moment" | "frame" | "memory" = "frame"): NotebookEntry {
  return { id, chapter, icon, name, hint, rarity, detector: { kind, source }, ...where };
}

function piece(id: string, pieces: readonly PieceKind[], name: string, hint: string, rarity: Rarity): NotebookEntry {
  return { id, chapter: "On its feet", icon: id, name, hint, rarity, needs: pieces[0], detector: { kind: "piece", pieces, source: "Life support transition · build kit solid" } };
}

function spot(place: PlaceId, solid: string, name: string, hint: string, rarity: Rarity): NotebookEntry {
  return { id: `spot:${place}`, chapter: "Places", icon: `spot:${place}`, name, hint, rarity, places: [place], detector: { kind: "support", place, solid, source: `Life support transition · ${place} solid: ${solid}` } };
}

export const CATALOG: readonly NotebookEntry[] = [
  meal("sugar", "Sugar", "Drop sugar ahead of the fly, or watch a spilt patch.", "common", { stampPlaces: ["picnic", "windowsill", "restaurant"] }),
  meal("honey", "Honey", "Offer a drop of honey.", "common", { stampPlaces: ["picnic", "kitchen", "windowsill"] }),
  meal("raspberry", "Raspberry", "Offer raspberry to a hungry fly.", "uncommon", NEVER_DAILY),
  meal("jam", "Jam", "Watch the jam beside the picnic jar, or drop jam once unlocked.", "uncommon", { places: PICNIC }),
  meal("strawberry juice", "Strawberry juice", "Watch the cut strawberry at the picnic.", "uncommon", { places: PICNIC }),
  meal("lemonade", "Lemonade", "Watch the picnic saucer or the lemonade at the bar.", "uncommon", { places: PICNIC, stampPlaces: ["picnic", "restaurant"] }),
  meal("orange", "Orange slice", "Watch the orange slice at the picnic.", "uncommon", { places: PICNIC }),
  meal("banana", "Banana", "Watch the banana on the counter or sill, or drop banana once unlocked.", "uncommon", { places: ["kitchen", "windowsill"] }),
  meal("peach juice", "Peach juice", "Look for juice by a cut peach.", "uncommon", { places: ["kitchen", "windowsill"] }),
  meal("grape juice", "Grape juice", "Look for the drops on the kitchen counter.", "uncommon", { places: KITCHEN }),
  meal("orange juice", "Orange juice", "Watch a pool of orange juice or the dried restaurant ring.", "uncommon", { places: ["kitchen", "windowsill", "restaurant"] }),
  meal("crumbs", "Crumbs", "Watch toast or bread crumbs, or a biscuit crumb brought in by a gust.", "uncommon", { places: ["kitchen", "restaurant"], stampPlaces: ["picnic", "kitchen", "restaurant"] }),
  meal("plum juice", "Plum juice", "Watch the cut plum in the windowsill bowl.", "rare", { places: WINDOWSILL }),
  meal("fig flesh", "Fig", "Watch the split fig on the potting bench.", "uncommon", { places: GREENHOUSE }),
  meal("tomato juice", "Tomato juice", "Watch the trail beside the fallen tomatoes.", "rare", { places: GREENHOUSE }),
  meal("grape agar", "Grape agar", "Watch the lab's agar dish when the fly is hungry.", "rare", { places: LAB }),
  meal("fly food", "Fly food", "Look for the wet grains on the lab bench.", "uncommon", { places: LAB }),
  meal("ketchup", "Ketchup", "Watch the ketchup on the restaurant menu or cap.", "uncommon", { places: RESTAURANT }),
  meal("bar", "A bite at the bar", "Watch the peach, lemon slices or cake crumbs at the bar.", "rare", { places: RESTAURANT }),
  meal("dessert", "Dessert", "Watch for a meal of coulis or tart crumbs at the pass.", "rare", { places: RESTAURANT }),
  meal("syrup", "Syrup", "Watch for syrup on the bar mat or at the host stand.", "rare", { places: RESTAURANT }),
  meal("mints", "Mints", "Watch the bowl of mints at the host stand.", "rare", { places: RESTAURANT }),
  meal("floor", "A floor find", "Watch the soda spill or fallen grape on the restaurant floor.", "rare", { places: RESTAURANT }),
  entry("walk", "On its feet", "steps", "Steps", "Watch its feet when it starts moving.", "common", "Life walking · physical ground displacement", { day: "day", ...QUIET }),
  entry("walk:metre", "On its feet", "steps", "A metre on foot", "Let it roam for a metre in one session.", "uncommon", "Life walking · same-day session ground distance", { day: "day", daily: false }),
  entry("backing", "On its feet", "backing", "Back steps", "Try a feather lightly over its back.", "uncommon", "Life backing · signed body ground speed", { day: "day" }),
  entry("climb", "On its feet", "climb", "Something to climb", "Give it a low surface to walk onto.", "common", "journal/moments.ts · Life walking onto a solid", { day: "day" }, "moment"),
  entry("edge", "On its feet", "edge", "At the table edge", "Watch it walk near the picnic table's rim.", "uncommon", "Life walking · picnic floor edge", { places: PICNIC, day: "day" }),
  piece("kit:tile", ["tile-blue", "tile-yellow", "tile-red"], "Over a tile", "Set a tile along its path.", "common"),
  piece("kit:dish", ["dish-blue", "dish-yellow"], "In a dish", "Watch for it to step or land on a dish.", "uncommon"),
  piece("kit:crumb", ["crumb"], "Over a crumb", "Set a kit crumb along its path.", "uncommon"),
  piece("kit:twig", ["twig"], "On a twig", "Watch for it to step or land on a twig.", "uncommon"),
  piece("kit:leaf", ["leaf"], "On a leaf", "Set a kit leaf along its path.", "common"),
  piece("kit:ramp", ["ramp"], "Onto a ramp", "Put the low end of a ramp along its path.", "uncommon"),
  piece("kit:wall", ["wall"], "Wall top", "Watch for a landing on top of a kit wall.", "rare"),
  entry("escape", "In the air", "takeoff", "Takeoff", "Swoop nearby while the fly is on its feet.", "common", "journal/moments.ts · Body jumped", { day: "day", ...QUIET }, "moment"),
  entry("takeoff:forward", "In the air", "takeoff", "Forward takeoff", "Watch the direction of its jump.", "uncommon", "Body jumped · forward takeoff intent", { day: "day", ...QUIET }),
  entry("takeoff:backward", "In the air", "backing", "Backward takeoff", "Swoop in front of the fly and watch its jump.", "uncommon", "Body jumped · backward takeoff intent", { day: "day" }),
  entry("flight", "In the air", "wings", "In flight", "Watch for a full second of wings in the air.", "common", "journal/moments.ts · Life flying dwell", { day: "day", ...QUIET }, "moment"),
  entry("flight:crossing", "In the air", "wings", "Long crossing", "Watch for a flight across the picnic table.", "rare", "Body airborne displacement · picnic table width", { places: PICNIC }),
  entry("land:high", "In the air", "perch", "High landing", "Watch for it to land above where it took off.", "rare", "Body landed · rise from launch to support"),
  entry("ledge", "In the air", "ledge", "Off a ledge", "Watch it walk off a raised surface.", "uncommon", "Body tookOff without jumped", NEVER_DAILY),
  entry("groom", "Resting", "groom", "Grooming", "Try a puff or a touch near its face.", "common", "journal/moments.ts · Life grooming dwell", QUIET, "moment"),
  entry("rest", "Resting", "rest", "A pause", "Leave it undisturbed for a moment.", "common", "Life resting · stillness dwell", QUIET),
  entry("sleep", "Resting", "sleep", "Asleep", "Leave it undisturbed at night.", "uncommon", "journal/moments.ts · Life sleeping", { day: "night" }, "moment"),
  entry("wake", "Resting", "wake", "Waking up", "Watch a sleeping fly until it moves again.", "uncommon", "Rhythm asleep · waking transition", { day: "night" }),
  entry("sleep:rain", "Resting", "rain", "Asleep in rain", "Watch a sleeping fly out in the picnic rain.", "rare", "Rhythm asleep across an actual rain contact", { places: PICNIC, day: "night" }),
  entry("rain", "Weather & visitors", "rain", "A raindrop", "Watch the fly at the picnic in the rain.", "uncommon", "Picnic or greenhouse rain contact", { places: ["picnic", "greenhouse"], daily: false }),
  entry("gust", "Weather & visitors", "wind", "Passing gust", "Leave the picnic quiet and watch for a gust.", "uncommon", "Picnic ambient gust at the fly", { places: PICNIC, daily: false }),
  entry("shadow", "Weather & visitors", "shadow", "Gull shadow", "Wait at the quiet picnic in daylight.", "rare", "Picnic gull shadow overlaps fly", { places: PICNIC }),
  entry("leaf:brush", "Weather & visitors", "leaf", "Brushed by a leaf", "Watch a loose leaf in the picnic breeze.", "rare", "Picnic loose-leaf contact", { places: PICNIC }),
  entry("bubble", "Weather & visitors", "bubble", "Bubble burst", "Watch a bubble drift into the fly at the picnic.", "uncommon", "Bubble burst against fly · contact", { places: PICNIC, day: "day", daily: false }),
  entry("snow", "Weather & visitors", "snow", "Snow day", "Watch the picnic as snow starts falling.", "common", "Picnic local snowfall transition", { places: PICNIC, daily: false }),
  entry("feather:face", "Your hand", "feather", "Feather touch", "Bring the feather to its face.", "common", "Feather contact · head region"),
  entry("finger:board", "Your hand", "finger", "Onto the finger", "Set a fingertip down just ahead of its walk.", "rare", "Life walked onto finger support"),
  entry("finger:ride", "Your hand", "finger", "Fingertip ride", "Move the fingertip gently while the fly is aboard.", "rare", "Finger carries fly while moving"),
  entry("swoop", "Your hand", "ball", "Jump in a swoop", "Swoop as the fly stands in the open.", "uncommon", "Body jumped during a ball approach", { day: "day" }),
  entry("company:near", "Together", "flies", "Near another fly", "Watch two flies come close together.", "uncommon", "Crowd positions · nearby dwell"),
  entry("company:meal", "Together", "flies", "Eating together", "Give nearby flies room at the same food.", "rare", "Local lives eating from the same patch at once"),
  entry("company:bump", "Together", "flies", "A bump", "Watch when two flies cross paths.", "uncommon", "Crowd capsule contact transition", NEVER_DAILY),
  // Every fly starts at the picnic: being there is no visit.
  ...PLACES.map(({ id, name, to }) => entry(`place:${id}`, "Places", id, name, `Take the fly to ${to}.`, "common", "journal/moments.ts · game place arrival", { places: [id], daily: false, quiet: id === "picnic" }, "moment")),
  spot("picnic", "saucer", "On the saucer", "Watch it step or land on the picnic saucer.", "uncommon"),
  spot("kitchen", "kitchen peach", "On the peach", "Watch it step or land on the kitchen peach.", "uncommon"),
  spot("windowsill", "sea glass", "Sea glass", "Watch it step or land on the sill's sea glass.", "uncommon"),
  spot("greenhouse", "trowel blade", "Trowel blade", "Watch it step or land on the trowel.", "uncommon"),
  spot("lab", "forceps", "On the forceps", "Watch it step or land on the lab's forceps.", "uncommon"),
  spot("restaurant", "menu", "On the menu", "Watch it step or land on the restaurant menu.", "uncommon"),
  entry("memory:changed", "Memories", "memory", "A changed connection", "Let it live among smells and food for a while.", "rare", "BrainDriver.exportMemory · changed quantized connection", QUIET, "memory"),
];

export const ENTRY_BY_ID: Readonly<Record<string, NotebookEntry | undefined>> = Object.assign(
  Object.create(null) as Record<string, NotebookEntry>,
  Object.fromEntries(CATALOG.map((e) => [e.id, e])),
);

/** Earlier journal entries keep their original food labels. */
const MEAL_ALIASES: ReadonlyMap<string, string> = new Map([
  ["meal:spilt sugar", "meal:sugar"],
  ["meal:biscuit crumb", "meal:crumbs"],
  ["meal:juice ring", "meal:orange juice"],
  ["meal:peach", "meal:bar"],
  ["meal:lemon", "meal:bar"],
  ["meal:cake crumbs", "meal:bar"],
  ["meal:coulis", "meal:dessert"],
  ["meal:tart crumbs", "meal:dessert"],
  ["meal:soda", "meal:floor"],
  ["meal:grape", "meal:floor"],
]);

export function entryForMoment(key: string): NotebookEntry | undefined {
  const entry = ENTRY_BY_ID[MEAL_ALIASES.get(key) ?? key];
  return entry?.detector.kind === "moment" ? entry : undefined;
}

// Both brain drivers use the FLYM wire format (packages/brain/src/learning.ts).
// Only read live exports. A saved blob is not evidence of a new observation.
export function entryForMemory(bytes: Uint8Array): NotebookEntry | undefined {
  if (bytes.byteLength < MEMORY.header) return undefined;
  const header = new DataView(bytes.buffer, bytes.byteOffset, MEMORY.header);
  if (header.getUint32(0, true) !== MEMORY.magic || header.getUint32(4, true) !== MEMORY.version) return undefined;
  const count = header.getUint32(12, true);
  const encoding = header.getUint32(16, true);
  const entries = header.getUint32(20, true);
  if (entries === 0 || entries > count || encoding > 1) return undefined;
  const stride = encoding === 0 ? MEMORY.entry : 1;
  if (bytes.byteLength !== MEMORY.header + stride * entries || (encoding === 1 && entries !== count)) return undefined;
  for (let i = MEMORY.header + stride - 1; i < bytes.byteLength; i += stride) {
    if (bytes[i] !== MEMORY.steps) return ENTRY_BY_ID["memory:changed"];
  }
  return undefined;
}
