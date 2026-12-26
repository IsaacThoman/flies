import type { Edition } from "../instrument.ts";
import type { PlaceId } from "./catalog.ts";
import { sceneFor as localScene } from "./edition.full.ts";
import { SCENES } from "./index.ts";
import type { Scene } from "./types.ts";

// Node tests, artwork and the private room harness need both sets. Shipping
// builds load edition.web.ts or edition.full.ts directly (scripts/webBuild.ts).
export function sceneFor(id: PlaceId, edition: Edition): Scene {
  return edition === "rooms" ? SCENES[id] : localScene(id);
}
