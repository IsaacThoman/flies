import type { IconId } from "@fly/ui";
import { LESSONS_UNLOCK } from "../lessons/catalog.ts";
import { isPlaceId, placeInfo } from "../places/catalog.ts";
import { STRINGS } from "./strings.ts";

const UNLOCK_ICONS: Readonly<Record<string, IconId>> = {
  "dish-blue": "piece-dish-blue", "dish-yellow": "piece-dish-yellow", "tile-red": "piece-tile-red",
  leaf: "piece-leaf", twig: "piece-twig", ramp: "piece-ramp", wall: "piece-wall",
  "blueprint-path": "blueprint-path", "blueprint-feeding-station": "blueprint-feeding-station",
  "blueprint-garden": "blueprint-garden", "blueprint-maze": "blueprint-maze",
  jam: "food-jam", berry: "food-berry", banana: "food-banana", "scent-drops": "food-scent-drops",
};

export function unlock(id: string) {
  if (id === LESSONS_UNLOCK) return { name: STRINGS.home.lessons, icon: "home-lessons" as IconId };
  if (isPlaceId(id)) return { name: placeInfo(id).name, icon: `place-${id}` as IconId };
  const foods = STRINGS.food as Readonly<Record<string, string>>;
  const pieces = STRINGS.notebook.kit as Readonly<Record<string, string>>;
  return { name: foods[id] ?? pieces[id] ?? id, icon: UNLOCK_ICONS[id] ?? "slot-build" };
}
