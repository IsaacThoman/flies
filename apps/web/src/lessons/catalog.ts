// What can be taught (docs/design.md, "Lessons"): each smell the world gives
// off, paired with sugar or with the ball. A lesson is the smell's scent drop
// set down by the fly; what it taught is read from the brain's own synapses
// (smell-memory.ts), never from the lesson itself.

import { SCENT_DROPS } from "@fly/world";
import type { ScentDropKind } from "@fly/world";
import type { IconId } from "@fly/ui";
import { UNLOCKS } from "../notebook/notebook.ts";

export type LessonKind = "sweet" | "fright";
export const LESSON_KINDS: readonly LessonKind[] = ["sweet", "fright"];

export type LessonSmell = {
  /** The smell-memory probe's name (smell-memory-map.ts), which the fly book's cards use too. */
  readonly smell: string;
  readonly drop: ScentDropKind;
  readonly icon: IconId;
};

const ICONS: Readonly<Record<ScentDropKind, IconId>> = {
  "scent-banana": "food-banana",
  "scent-fruit": "food-berry",
  "scent-vinegar": "food-vinegar",
  "scent-fly-food": "food-scent-drops",
  "scent-soda": "food-soda",
};

/** Every scent drop is a lesson, in the order the drops come on the shelf. */
export const LESSON_SMELLS: readonly LessonSmell[] = (Object.keys(SCENT_DROPS) as ScentDropKind[]).map((drop) => ({
  smell: SCENT_DROPS[drop].memory,
  drop,
  icon: ICONS[drop],
}));

export const lessonSmell = (smell: string) => LESSON_SMELLS.find((s) => s.smell === smell);

/** Lessons need their scent drops, which the notebook unlocks at this many sightings. */
export const LESSONS_UNLOCK = "scent-drops";
export const LESSONS_SIGHTINGS = UNLOCKS.find(({ ids }) => ids.includes(LESSONS_UNLOCK))!.count;
