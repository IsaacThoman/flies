import { TV_FRAME } from "../../display.ts";
import type { Frame } from "../../display.ts";
import { UNLOCKS } from "../../notebook/notebook.ts";
import { PLACES } from "../../places/catalog.ts";
import type { PlaceId } from "../../places/catalog.ts";
import { safeRect } from "../layout.ts";

const thresholds = new Map(UNLOCKS.flatMap(({ count, ids }) => ids.map((id) => [id, count] as const)));

const placeThreshold = (id: PlaceId) => thresholds.get(id) ?? 0;

export const POSTCARD_ORDER = [...PLACES].sort((a, b) => placeThreshold(a.id) - placeThreshold(b.id));

export function placeCards(notebook: { isUnlocked(id: string): boolean }, home: PlaceId, here: PlaceId) {
  return POSTCARD_ORDER.map((place) => ({
    ...place,
    home: place.id === home,
    here: place.id === here,
    locked: place.id === home || notebook.isUnlocked(place.id) ? 0 : placeThreshold(place.id),
  }));
}

export type PlaceCardState = ReturnType<typeof placeCards>[number];

export function placesLayout(frame: Frame) {
  const safe = safeRect(frame);
  const portrait = safe.w < safe.h * 0.9;
  const short = safe.h < 360;
  const side = frame !== TV_FRAME && !portrait && !short && safe.w >= 680;
  const margin = frame.coarse ? 10 : 36;
  const w = Math.max(1, Math.min(portrait ? 364 : side ? Math.min(570, safe.w - 186) : 736, safe.w - 2 * margin));
  const columns = portrait ? 1 : short || w < 490 ? 2 : 3;
  const rows = short ? 1 : 2;
  const h = Math.max(1, Math.min(portrait ? 460 : 394, safe.h - 2 * margin));
  const x = safe.x + (side ? safe.w - w - margin : (safe.w - w) / 2);
  const y = safe.y + (portrait ? safe.h - h - margin : (safe.h - h) / 2);
  return { x, y, w, h, columns, rows, side, portrait };
}
