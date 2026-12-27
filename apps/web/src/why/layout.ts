import { uiPreferences } from "@fly/ui";
import type { Frame } from "../display.ts";
import { NERVES_VIEW } from "../nerves/panel.ts";
import { safeRect } from "../ui/layout.ts";
import type { Rect } from "../ui/layout.ts";
import type { Why } from "./pick.ts";

/**
 * The living world keeps a window at the left, or above the panel in portrait.
 * On a phone the anatomy moves up beside the title to give the chart its full
 * width. All the targets, including the scrub area, share these coordinates.
 */
export function cardLayout(frame: Frame) {
  const a = safeRect(frame);
  const stacked = a.w < 390 || (a.w < 560 && a.w < a.h);
  const width = Math.min(a.w - 16, stacked ? 430 : Math.min(564, Math.max(366, a.w * 0.72)));
  const height = Math.min(a.h - 16, stacked ? Math.min(462, Math.max(374, a.h * 0.79)) : 354);
  const w = Math.max(1, width), h = Math.max(1, height);
  const x = a.x + (stacked ? (a.w - w) / 2 : Math.max(8, a.w - w - 12));
  const y = a.y + (stacked ? Math.max(8, a.h - h - 8) : (a.h - h) / 2);
  const compact = w < 476 || h < 298;
  const pad = compact ? 12 : 18;
  const footer = compact ? 50 : 60;
  const header = stacked ? Math.max(96, Math.min(124, h - 278)) : compact ? 44 : 58;
  const bottom = h - footer;
  const pictureH = Math.max(1, stacked ? header - 24 : Math.min(210, bottom - header - 14, w * 0.42));
  const scale = pictureH / (NERVES_VIEW.top - NERVES_VIEW.bottom);
  const picture: Rect = {
    x: pad + 4,
    y: stacked ? 12 : (header + bottom - pictureH) / 2,
    w: 2 * NERVES_VIEW.halfWidth * scale, h: pictureH,
  };
  const beside = picture.x + picture.w + (compact ? 16 : 24);
  const left = stacked ? pad : beside;
  const field: Rect = { x: left, y: header, w: Math.max(1, w - pad - left), h: Math.max(1, bottom - header) };
  // Move the rates beside the anatomy in portrait. The entire space to
  // the right of the row names then belongs to the chart and scrubber.
  const text = uiPreferences.textScale;
  // On a short phone both side columns must fit a signed timestamp.
  const side = Math.min(field.w * 0.35, 70 * text);
  const labelWidth = stacked ? Math.min(field.w * 0.39, 78 * text) : compact ? side : Math.min(field.w * 0.39, 94 * text);
  const rateWidth = stacked ? 0 : compact ? side : Math.min(field.w * 0.31, 76 * text);
  const track: Rect = {
    x: left + labelWidth, y: bottom - (stacked ? 32 : 20),
    w: Math.max(1, field.w - labelWidth - rateWidth), h: 2,
  };
  const target = 44, center = w / 2, cy = h - footer / 2 - 1;
  const separation = Math.min(60, Math.max(target, (w - 150) / 2));
  const control = (cx: number): Rect => ({ x: cx - target / 2, y: cy - target / 2, w: target, h: target });
  const close = { x: w - target - 3, y: compact ? 0 : 6, w: target, h: target };
  const seek: Rect = { x: track.x - 9, y: field.y, w: track.w + 18, h: field.h };
  return {
    bounds: { x, y, w, h }, rect: { x, y, width: w, height: h },
    picture, scale, field, track, seek, pad, compact, stacked,
    titleX: stacked ? beside : pad,
    close, prev: control(center - separation), play: control(center), next: control(center + separation),
  };
}

export type ReplayLayout = ReturnType<typeof cardLayout>;

export function contains(r: Rect, x: number, y: number) {
  return x >= r.x && x < r.x + r.w && y >= r.y && y < r.y + r.h;
}

export function sampleX(track: Rect, why: Pick<Why, "from" | "to">, at: number) {
  return track.x + track.w * (at - why.from) / Math.max(1, why.to - 1 - why.from);
}

export function replaySeek(layout: ReplayLayout, why: Pick<Why, "from" | "to">, x: number, y: number) {
  const { bounds, track, seek } = layout;
  const local = x - bounds.x;
  if (!contains(seek, local, y - bounds.y) || why.to <= why.from) return null;
  const share = Math.max(0, Math.min(1, (local - track.x) / track.w));
  return why.from + share * (why.to - 1 - why.from);
}
