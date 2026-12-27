// Every place by its id, for what needs the place a table is in without
// drawing it: the room server. The game's own list, with the places' names,
// is apps/web/src/places/catalog.ts (a test holds them to the same ids).

import { GREENHOUSE } from "./greenhouse.ts";
import { KITCHEN } from "./kitchen.ts";
import { LAB } from "./lab.ts";
import { PICNIC } from "./picnic.ts";
import { RESTAURANT } from "./restaurant.ts";
import { WINDOWSILL } from "./windowsill.ts";
import type { Place } from "./world.ts";

export const WORLDS: Readonly<Record<string, Place>> = { greenhouse: GREENHOUSE, picnic: PICNIC, windowsill: WINDOWSILL, lab: LAB, restaurant: RESTAURANT, kitchen: KITCHEN };

// Keep the directory with its floors so other protocol constants can ship without them.
export const WORLD_IDS: readonly string[] = Object.freeze(Object.keys(WORLDS));
