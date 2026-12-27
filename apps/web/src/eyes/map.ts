// The two eyes use the same scale, even where one has a few more columns.
// Screen x goes right, screen y down. A facet looking straight ahead belongs
// on the inside edge of its own map, including where the two eyes overlap.

import { EYE_GEOMETRY } from "@fly/brain";
import type { EyeMap } from "@fly/brain";
import { uiPreferences } from "@fly/ui";
import type { Frame } from "../display.ts";
import { BENCH_INSET, BENCH_SPLIT, benchMode } from "../nerves/panel.ts";

/** One instanced draw. The field and caption come before the facets. */
export const FIRST_FACET = 2;

export type FacetGrid = {
  /** x and y in facet spacings, then eye (0 left, 1 right), in the very order of the light arrays. */
  offsets: Float32Array;
  width: number;
  height: number;
};

/**
 * Invert the azimuthal equidistant projection in the brain's facetDirection.
 * This recovers the actual hexagonal lattice without depending on a particular
 * connectome or sorting its columns. Only done when a new map arrives.
 */
export function facetGrid(map: EyeMap): FacetGrid {
  const rad = Math.PI / 180;
  const a = EYE_GEOMETRY.azimuth * rad, e = EYE_GEOMETRY.elevation * rad;
  const ca = Math.cos(a), sa = Math.sin(a), ce = Math.cos(e), se = Math.sin(e);
  const spacing = EYE_GEOMETRY.spacing * rad;
  const offsets = new Float32Array(FIRST_FACET * 3 + map.left.directions.length + map.right.directions.length);
  offsets[2] = -2;
  offsets[5] = -1;
  let o = FIRST_FACET * 3;
  let back = Infinity, front = -Infinity, bottom = Infinity, top = -Infinity;
  for (let side = 0; side < 2; side++) {
    const d = side ? map.right.directions : map.left.directions;
    for (let i = 0; i < d.length; i += 3) {
      const x = side ? d[i] : -d[i], y = d[i + 1], z = d[i + 2];
      const out = sa * x + ca * y;
      const along = -ca * x + sa * y, up = ce * z - se * out;
      const r = Math.hypot(along, up);
      const scale = r > 0 ? Math.atan2(r, ce * out + se * z) / (r * spacing) : 0;
      const h = along * scale, v = up * scale;
      back = Math.min(back, h);
      front = Math.max(front, h);
      bottom = Math.min(bottom, v);
      top = Math.max(top, v);
      offsets[o++] = h;
      offsets[o++] = v;
      offsets[o++] = side;
    }
  }
  const midX = (back + front) / 2, midY = (bottom + top) / 2;
  for (let i = FIRST_FACET * 3; i < offsets.length; i += 3) {
    offsets[i] = (offsets[i] - midX) * (offsets[i + 2] ? -1 : 1);
    offsets[i + 1] = midY - offsets[i + 1];
  }
  // The far tips of a flat-topped hexagon extend half a spacing / cos(30°).
  return { offsets, width: front - back + 2 / Math.sqrt(3), height: top - bottom + 1 };
}

// Allow for "Right" and "Picture only" at the largest type size.
const NAME_WIDTH = 58, PICTURE_WIDTH = 124;

function landscapePhone(frame: Frame, faderLeft: number, room: number, row: number, grid: FacetGrid) {
  const { design, safe } = frame;
  // Keep a square of the world clear for the fly and hand. The entire
  // unfold must pass above the tool name (36 du, 2 above the Tray).
  const cx = design.width / 2;
  const gap = Math.max(room, PICTURE_WIDTH + 16);
  const side = Math.min(cx - safe.left, cx - safe.right, faderLeft - cx) - 8 - gap / 2;
  const height = room - 38 - 12;
  if (side < NAME_WIDTH || height <= row) return;

  // Below three CSS pixels per facet, try the names outside the maps.
  const stacked = Math.min(side / grid.width, (height - row) / grid.height);
  const beside = Math.min((side - NAME_WIDTH - 8) / grid.width, height / grid.height);
  const inline = stacked * frame.unit < 3 && beside > stacked;
  const pitch = inline ? beside : stacked;
  const w = grid.width * pitch, h = grid.height * pitch;
  const slot = inline ? w + 8 + NAME_WIDTH : Math.max(w, NAME_WIDTH);
  const span = gap + 2 * slot;
  const apart = gap + (inline ? w : slot);
  const labelApart = inline ? span - NAME_WIDTH : apart;
  const cy = safe.top + 8 + (inline ? 0 : row) + h / 2;
  const labelY = inline ? cy - row / 2 : safe.top + 4;
  const fadeFrom = Math.max(labelY + row, cy - h * 0.14);
  const fieldBottom = Math.min(safe.top + room, cy + h / 2 + room * 0.15);
  const clearAt = safe.top + room * 0.55;
  return { split: 0, cx, cy, pitch, apart, span, row, caption: row, labelY, labelApart, fadeFrom, fieldBottom, clearAt };
}

/** All distances in design units. The bench has the Fader on the world side of the split. */
export function eyesLayout(frame: Frame, trayTop: number, faderLeft: number, grid: FacetGrid, pictureOnly: boolean, faderTop = 0) {
  const { design, safe } = frame;
  const bench = benchMode(frame);
  const split = bench ? design.width * BENCH_SPLIT : 0;
  const bottom = design.height - safe.bottom;
  const room = Math.max(1, (bench ? bottom : Math.min(trayTop, bottom)) - safe.top);
  const row = Math.ceil(21 * uiPreferences.textScale);
  const caption = row + (pictureOnly ? Math.ceil(18 * uiPreferences.textScale) : 0);
  // The camera settles the fly two thirds of the way down the remaining world.
  // In portrait the pair can usually sit entirely above the Fader.
  const band = bench ? room : Math.min(room, Math.max(room / 2, caption + 40));
  const above = safe.top + band + 8 <= faderTop;
  const inset = bench ? BENCH_INSET : 8;
  const left = Math.max(split, safe.left) + inset;
  const right = Math.min(design.width - safe.right, bench || above ? Infinity : faderLeft) - inset;
  const width = Math.max(1, right - left);
  const gap = Math.min(22, width * 0.06);
  const pitch = Math.max(0, Math.min((width - gap) / (2 * grid.width), (band - caption - 12) / grid.height));
  // A nearly square window can still fit larger maps above the fly.
  if (frame.coarse && !bench && design.width > design.height) {
    const phone = landscapePhone(frame, faderLeft, room, row, grid);
    if (phone && phone.pitch > pitch) return phone;
  }
  const w = grid.width * pitch, h = grid.height * pitch;
  // On a wide screen leave the space directly above the head open.
  const centered = Math.min(design.width - 2 * left, 2 * right - design.width);
  const apart = Math.max(w + gap, Math.min(60, width / 2), bench ? 0 : Math.min(w * 1.9, centered - w));
  const span = Math.min(width, Math.max(apart + Math.max(w, NAME_WIDTH), pictureOnly ? PICTURE_WIDTH : 0));
  const cx = bench ? left + width / 2 : Math.max(left + span / 2, Math.min(right - span / 2, design.width / 2));
  // Put the words on the darkest part of the field. The shading then gives
  // way to the fly, without a band across its head or a backing behind text.
  const cy = safe.top + (band + caption + 4) / 2;
  const labelY = cy - h / 2 - caption - 4;
  const fadeFrom = cy - h * 0.14;
  const fieldBottom = bench ? design.height : Math.min(trayTop, cy + h / 2 + room * 0.15);
  return { split, cx, cy, pitch, apart, span, row, caption, labelY, labelApart: apart, fadeFrom, fieldBottom, clearAt: 0 };
}

export type EyesLayout = ReturnType<typeof eyesLayout>;
