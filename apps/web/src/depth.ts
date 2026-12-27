// One continuous coordinate for the thumb, pinch and orbit. The two zoom
// intervals have very different spans, so each gets a logarithmic scale.
import { TV_FRAME } from "./display.ts";
import type { Frame } from "./display.ts";
import { BENCH_SPLIT } from "./nerves/panel.ts";

export const FLY_DISTANCE = 11.1;
export const INSIDE_DISTANCE = 5;
export const SCALE_WIDTH = 88;
const CLOSE_SPAN = Math.log(FLY_DISTANCE / INSIDE_DISTANCE);

/** The player's orbit, in mm. Beyond Inside the eyes open at the same distance. */
export function depthDistance(depth: number, place: number) {
  if (depth <= 1) return place;
  if (depth >= 3) return INSIDE_DISTANCE;
  if (depth === 2) return FLY_DISTANCE;
  return depth < 2 ? FLY_DISTANCE * (place / FLY_DISTANCE) ** (2 - depth)
    : FLY_DISTANCE * Math.exp((2 - depth) * CLOSE_SPAN);
}

/** Carry the same pinch rate on through the eyes. A pinch out stops at Place:
 *  only an explicit step or release on Shelf should leave the world. */
export function depthAfterZoom(depth: number, factor: number, place: number) {
  if (factor === 1 || !(factor > 0)) return depth;
  const outer = Math.log(place / FLY_DISTANCE);
  const travel = (depth - 2) * (depth < 2 ? outer : CLOSE_SPAN) - Math.log(factor);
  return Math.min(4, Math.max(1, 2 + travel / (travel < 0 ? outer : CLOSE_SPAN)));
}

/** The right edge belongs to the Fader. On the bench it is the right edge
 *  of the world portion, leaving the full instrument field on the other side. */
export function depthLayout(frame: Frame, trayTop: number, bench: boolean) {
  const { width, height } = frame.design;
  const { safe, coarse } = frame;
  const inset = frame === TV_FRAME ? 0 : 8;
  const top = safe.top + inset;
  const right = Math.min(width - safe.right, bench ? width * BENCH_SPLIT : width) - inset;
  const w = 36;
  const x = right - w;
  const short = Math.min(width, height) < 400;
  const trayEdge = (width + safe.left - safe.right) / 2 + 164 + 8;
  const beside = !bench && width > height && x >= trayEdge;
  const bottom = beside ? height - safe.bottom - inset : trayTop - 8;
  const h = Math.max(1, Math.min(short ? 168 : 200, bottom - top));
  const room = bottom - top - h;
  // Leave the Inside tick in clear space. On small portrait phones it sits
  // below the fly; on a bench it sits above the fly, clear of the split.
  const compact = width < height && bottom - top < 460;
  const above = beside && right - SCALE_WIDTH < trayEdge;
  const below = room >= 40 && !compact && !above;
  const offset = bench ? 4 : coarse && width < height ? room - (below ? 40 : 0)
    : above ? Math.max(Math.min(room, 36), room / 2) : room / 2;
  return { x, y: top + Math.max(0, Math.min(room, offset)), w, h, below, above };
}
