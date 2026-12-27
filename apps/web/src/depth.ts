// One continuous coordinate for the thumb, pinch and orbit. The zoom
// intervals have very different spans, so each gets a logarithmic scale.
import { TV_FRAME } from "./display.ts";
import type { Frame } from "./display.ts";
import { BRAIN, EYES } from "./instrument.ts";
import { BENCH_SPLIT } from "./nerves/panel.ts";

export const FLY_DISTANCE = 11.1;
export const INSIDE_DISTANCE = 5;
export const SCALE_WIDTH = 88;
export const FADER_END = 12;
export const SCALE_HEIGHT = 28;
const CLOSE_SPAN = Math.log(FLY_DISTANCE / INSIDE_DISTANCE);
export const BRAIN_ZOOM = 4;
const LENS_SPAN = Math.log(BRAIN_ZOOM);

/** The orbit stays outside the fly. Past Inside only the lens changes. */
export function depthDistance(depth: number, place: number) {
  if (depth <= 1) return place;
  if (depth >= 3) return INSIDE_DISTANCE;
  if (depth === 2) return FLY_DISTANCE;
  return depth < 2 ? FLY_DISTANCE * (place / FLY_DISTANCE) ** (2 - depth)
    : FLY_DISTANCE * Math.exp((2 - depth) * CLOSE_SPAN);
}

/** The same change of scale crosses a tick in either direction. Shelf and
 * Eyes are deliberate choices, outside the continuous zoom range. */
export function depthAfterZoom(depth: number, factor: number, place: number) {
  if (factor === 1 || !(factor > 0)) return depth;
  if (depth > BRAIN) return factor > 1 ? BRAIN : depth;
  const outer = Math.log(place / FLY_DISTANCE);
  const start = depth > 3 ? CLOSE_SPAN + (depth - 3) * LENS_SPAN :
    (depth - 2) * (depth < 2 ? outer : CLOSE_SPAN);
  const travel = start - Math.log(factor);
  const next = travel > CLOSE_SPAN ? Math.min(BRAIN, 3 + (travel - CLOSE_SPAN) / LENS_SPAN) :
    Math.max(1, 2 + travel / (travel < 0 ? outer : CLOSE_SPAN));
  // The next remote step uses floor/ceil. An exact reverse pinch must not
  // leave it one floating-point rounding error short of the tick.
  const tick = Math.round(next);
  return Math.abs(next - tick) < 1e-10 ? tick : next;
}

/** The right edge belongs to the Fader. On the bench it is the right edge
 *  of the world portion, leaving the full instrument field on the other side. */
export function depthLayout(frame: Frame, trayTop: number, bench: boolean) {
  const { width, height } = frame.design;
  const { safe, coarse } = frame;
  const inset = frame === TV_FRAME ? 0 : 8;
  const right = Math.min(width - safe.right, bench ? width * BENCH_SPLIT : width) - inset;
  const w = 36;
  const x = right - w;
  const short = Math.min(width, height) < 400;
  const trayEdge = (width + safe.left - safe.right) / 2 + 164 + 8;
  const beside = !bench && width > height && x >= trayEdge;
  // Keep the full end targets, half an interval past each icon.
  const interval = short ? 36 : 44;
  const overhang = interval / 2 - FADER_END;
  const top = safe.top + overhang;
  const bottom = (beside ? height - safe.bottom : trayTop - 2) - overhang;
  const row = SCALE_HEIGHT + 2;
  const h = Math.max(1, Math.min(2 * FADER_END + EYES * interval, bottom - top));
  const room = bottom - top - h;
  // Leave the Inside tick in clear space. On small portrait phones it sits
  // below the fly; on a bench it sits above the fly, clear of the split.
  const compact = width < height && bottom - top < 460;
  const above = beside && room >= row && right - SCALE_WIDTH < trayEdge;
  const below = beside ? room >= row && !above : room >= 40 && !compact;
  const offset = bench ? 4 : coarse && width < height ? room - (below ? 40 : 0) : room / 2;
  const y = top + Math.max(above ? row : 0, Math.min(room - (below ? row : 0), offset));
  // Where a whole row would cost a fingertip its space, put the ruler
  // alongside the rail, at the top if the Tray occupies the lower corner.
  const scaleY = below ? h + overhang + 2 : above ? -overhang - row : beside ? safe.top - y : h - SCALE_HEIGHT;
  return { x, y, w, h, below, above, scaleY };
}
