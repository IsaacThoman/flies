import { TV_FRAME } from "../../display.ts";
import type { Frame } from "../../display.ts";
import { UNLOCKS, sealOf } from "../../notebook/notebook.ts";
import type { NotebookDocument } from "../../notebook/notebook.ts";
import { PLACES } from "../../places/catalog.ts";
import type { PlaceId } from "../../places/catalog.ts";
import { safeRect, sheetHeight, sheetWidth } from "../layout.ts";

const thresholds = new Map(UNLOCKS.flatMap(({ count, ids }) => ids.map((id) => [id, count] as const)));

const placeThreshold = (id: PlaceId) => thresholds.get(id) ?? 0;

export const POSTCARD_ORDER = [...PLACES].sort((a, b) => placeThreshold(a.id) - placeThreshold(b.id));

export function placeCards(doc: NotebookDocument, home: PlaceId, here: PlaceId) {
  return POSTCARD_ORDER.map((place) => ({
    ...place,
    home: place.id === home,
    here: place.id === here,
    seal: place.id === home ? undefined : sealOf(doc, place.id),
  }));
}

export type PlaceCardState = ReturnType<typeof placeCards>[number];

export function placesLayout(frame: Frame) {
  const safe = safeRect(frame);
  const portrait = safe.w < safe.h * 0.9;
  const short = safe.h < 360;
  // The TV's safe area is its title-safe area, already well in from the edge.
  const margin = frame === TV_FRAME ? 8 : frame.coarse ? 10 : 36;
  const side = !portrait;
  const w = side ? sheetWidth(safe.w, margin, 570) : Math.max(1, Math.min(364, safe.w - 2 * margin));
  const columns = portrait ? 1 : short || w < 490 ? 2 : 3;
  const rows = short ? 1 : 2;
  const h = portrait ? sheetHeight(safe.h, margin, 438) : Math.max(1, Math.min(394, safe.h - 2 * margin));
  const x = safe.x + (side ? safe.w - w - margin : (safe.w - w) / 2);
  const y = safe.y + (portrait ? safe.h - h - margin : (safe.h - h) / 2);
  return { x, y, w, h, columns, rows, side, portrait };
}
