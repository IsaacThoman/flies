import { cafe } from "./cafe/index.ts";
import type { PlaceId } from "./catalog.ts";
import { lab } from "./lab/index.ts";
import { picnic } from "./picnic/index.ts";
import type { Scene } from "./types.ts";
import { windowsill } from "./windowsill/index.ts";

export function sceneFor(id: PlaceId): Scene {
  if (id === "picnic") return picnic;
  if (id === "windowsill") return windowsill;
  // Café occupies the old restaurant's place in a local save. The private
  // room protocol still shares coordinates on the original restaurant floor.
  if (id === "restaurant") return cafe;
  return lab;
}
