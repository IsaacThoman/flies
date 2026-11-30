import { CHAPTER_COLOR } from "@fly/ui";
import type { BookEntry, IconId, TabItem } from "@fly/ui";
import { TV_FRAME } from "../../display.ts";
import type { Frame } from "../../display.ts";
import { CATALOG, ENTRY_BY_ID } from "../../notebook/catalog.ts";
import type { Chapter, NotebookEntry } from "../../notebook/catalog.ts";
import { sightedToday } from "../../notebook/notebook.ts";
import type { Grant, NotebookDocument, PictureRef } from "../../notebook/notebook.ts";
import { PLACES } from "../../places/catalog.ts";
import { safeRect } from "../layout.ts";
import { STRINGS } from "../strings.ts";

const WORDS = STRINGS.notebook;
const CHAPTERS = Object.entries(STRINGS.chapters) as [keyof typeof STRINGS.chapters, Chapter][];
export const NOTEBOOK_TABS: readonly TabItem[] = [
  { id: "today", icon: "home-notebook", label: WORDS.today, shortLabel: WORDS.shortChapters.today },
  ...CHAPTERS.map(([id, label]): TabItem => ({
    id, label, icon: `chapter-${id}`, color: CHAPTER_COLOR[id],
    shortLabel: WORDS.shortChapters[id],
  })),
];
export const CHAPTER_ENTRIES = [[], ...CHAPTERS.map(([, name]) => CATALOG.filter((entry) => entry.chapter === name))];
const shortDate = new Intl.DateTimeFormat(undefined, { month: "short", day: "numeric" });
const dateFormat = new Intl.DateTimeFormat(undefined, { day: "numeric", month: "short", year: "numeric" });
export const notebookDate = (at: number) => Number.isFinite(new Date(at).getTime()) ? dateFormat.format(at) : "";

export function notebookLayout(frame: Frame) {
  const safe = safeRect(frame);
  const portrait = safe.w < safe.h * 0.9;
  const margin = frame.coarse ? 8 : 28;
  const side = frame !== TV_FRAME && !portrait && safe.h >= 390 && safe.w >= 680;
  const w = Math.max(1, side ? Math.min(660, Math.max(500, safe.w - 192)) : Math.min(740, safe.w - 2 * margin));
  const wide = w >= 490;
  const header = safe.h < 365 ? 38 : 48;
  const h = Math.max(1, Math.min(portrait ? 520 : 408, safe.h - 2 * margin - header));
  const x = safe.x + (side ? safe.w - w - margin : (safe.w - w) / 2);
  const y = safe.y + (portrait ? safe.h - h - header - margin : (safe.h - h - header) / 2);
  return { x, y, w, h, header, wide, side };
}

const MEAL_ICONS: Readonly<Record<string, IconId>> = {
  sugar: "food-sugar", honey: "food-honey", raspberry: "food-berry", jam: "food-jam",
  "strawberry-juice": "food-strawberry", lemonade: "food-lemonade", orange: "food-orange", banana: "food-banana",
  "peach-juice": "food-jam", "grape-juice": "food-berry", "orange-juice": "food-jam", crumbs: "piece-crumb",
  "plum-juice": "food-berry", "fig-flesh": "food-jam", "tomato-juice": "food-jam", "grape-agar": "piece-dish-blue",
  "fly-food": "food-sugar", ketchup: "food-ketchup", bar: "food-coffee", dessert: "piece-crumb",
  syrup: "food-honey", mints: "food-sugar", floor: "piece-crumb",
};
const ENTRY_ICONS: Readonly<Record<string, IconId>> = {
  steps: "entry-steps", backing: "act-backing", climb: "entry-climb", edge: "entry-edge",
  takeoff: "entry-takeoff", wings: "entry-wings", perch: "entry-perch", ledge: "entry-ledge",
  groom: "entry-groom", rest: "act-resting", sleep: "act-sleeping", wake: "entry-wake",
  rain: "weather-rain", wind: "breeze-gentle", shadow: "entry-shadow", leaf: "piece-leaf",
  bubble: "entry-bubble", snow: "weather-snow", feather: "slot-feather", finger: "slot-finger",
  ball: "slot-ball", flies: "entry-flies", memory: "entry-memory",
  "kit:tile": "piece-tile-blue", "kit:dish": "piece-dish-blue", "kit:crumb": "piece-crumb",
  "kit:twig": "piece-twig", "kit:leaf": "piece-leaf", "kit:ramp": "piece-ramp", "kit:wall": "piece-wall",
};

/** A spot is the thing it stood on, where one reads at icon size; else its place's postcard icon. */
const SPOT_ICONS: Readonly<Record<string, IconId>> = { "spot:picnic": "piece-dish-yellow", "spot:kitchen": "food-orange" };

export function entryIcon(entry: NotebookEntry): IconId {
  if (entry.chapter === "Places") return SPOT_ICONS[entry.icon] ?? `place-${entry.icon.replace("spot:", "")}` as IconId;
  return (entry.chapter === "Meals" ? MEAL_ICONS : ENTRY_ICONS)[entry.icon] ?? "entry-unseen";
}

export function bookEntry(entry: NotebookEntry, grant: Grant | undefined, flyName: (id: string) => string): BookEntry {
  return {
    id: entry.id, icon: entryIcon(entry), label: grant ? entry.name : WORDS.unseen,
    accessName: grant ? undefined : WORDS.unseenSighting,
    description: grant ? undefined : entry.hint,
    state: grant?.[4] ? "photographed" : grant ? "seen" : "unseen",
    stars: grant?.[4]?.[1], metadata: grant ? WORDS.credit(Number.isFinite(new Date(grant[0]).getTime()) ? shortDate.format(grant[0]) : "", flyName(grant[1])) : undefined,
  };
}

/** The owner's photo may live in a different album from the fly it depicts. */
export function entryPictures(grant: Grant, album: string): PictureRef[] {
  const pictures: PictureRef[] = [];
  if (grant[4]) pictures.push([album, grant[4][0]]);
  if (grant[3]) pictures.push(grant[3]);
  return pictures;
}

export function dailyRows(doc: NotebookDocument) {
  return (doc.today?.entries ?? []).flatMap((id) => {
    const entry = ENTRY_BY_ID[id];
    return entry ? [{ entry, checked: sightedToday(doc, id) }] : [];
  });
}

export type Stamp = { id: string; name: string; icon: IconId; rule: string; earned: boolean };

const STAMP_MILESTONES = [
  ["first", 1, "stamp-first"], ["entries:10", 10, "stamp-ten"],
  ["entries:25", 25, "stamp-twenty-five"], ["entries:50", 50, "stamp-fifty"],
] as const;

export function notebookStamps(doc: NotebookDocument): Stamp[] {
  const earned = new Set(doc.stamps);
  return [
    ...STAMP_MILESTONES.map(([id, n, icon]) => ({
      id, icon, name: n === 1 ? WORDS.first : WORDS.milestone(n), rule: WORDS.milestoneRule(n), earned: earned.has(id),
    })),
    ...CHAPTERS.map(([, chapter]): Stamp => ({
      id: `chapter:${chapter}`, name: chapter, icon: "stamp-chapter", rule: WORDS.chapterRule(chapter),
      earned: earned.has(`chapter:${chapter}`),
    })),
    ...PLACES.map(({ id, name, to }): Stamp => ({
      id: `place:${id}`, name, icon: "stamp-place", rule: WORDS.placeRule(to), earned: earned.has(`place:${id}`),
    })),
    {
      id: "day", name: WORDS.dailyStamp, icon: "stamp-today", rule: WORDS.dailyRule,
      earned: doc.stamps.some((id) => id.startsWith("day:")),
    },
  ];
}
