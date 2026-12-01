// Text for the kit: one call to set the face and size, and the rules for
// what doesn't fit. A label is one line and ends in an ellipsis when it is too
// long; a sentence wraps to a few lines and the last ends in an ellipsis. Never
// smaller than TYPE.min: a long label is cut, not shrunk out of reach.

import { COLOR, TYPE, typeface } from "./tokens.ts";
import { uiPreferences } from "../preferences.ts";

type Ctx = CanvasRenderingContext2D;

export type Ink = "ink" | "soft" | "onJelly" | "muted";
const INKS: Record<Ink, string> = { ink: COLOR.ink, soft: COLOR.inkSoft, onJelly: COLOR.onJelly, muted: COLOR.mutedInk };

const ELLIPSIS = "…";

export function setType(g: Ctx, size: number, weight = 700) {
  g.font = typeface(Math.max(TYPE.min, size) * uiPreferences.textScale, weight);
}

export function measure(g: Ctx, value: string, size: number, weight = 700): number {
  setType(g, size, weight);
  return g.measureText(value).width;
}

/** `value` cut to fit `width` at `size`, ending in an ellipsis if it was cut. */
export function fit(g: Ctx, value: string, width: number, size: number, weight = 700): string {
  setType(g, size, weight);
  if (g.measureText(value).width <= width) return value;
  // Whole code points, so an emoji or accented letter is never split.
  const chars = Array.from(value);
  let lo = 0;
  let hi = chars.length;
  while (lo < hi) {
    const mid = (lo + hi + 1) >> 1;
    if (g.measureText(chars.slice(0, mid).join("").trimEnd() + ELLIPSIS).width <= width) lo = mid;
    else hi = mid - 1;
  }
  return lo === 0 ? ELLIPSIS : chars.slice(0, lo).join("").trimEnd() + ELLIPSIS;
}

/** `value` wrapped to `width`, at most `lines` lines; the last is cut with an ellipsis if more was left. */
export function lines(g: Ctx, value: string, width: number, size: number, maxLines = 3, weight = 700): string[] {
  setType(g, size, weight);
  const out: string[] = [];
  const words = value.split(/\s+/).filter(Boolean);
  let line = "";
  for (let i = 0; i < words.length; i++) {
    let word = words[i];
    const next = line ? `${line} ${word}` : word;
    if (g.measureText(next).width <= width) {
      line = next;
      continue;
    }
    if (out.length === maxLines - 1) {
      out.push(fit(g, [line, ...words.slice(i)].filter(Boolean).join(" "), width, size, weight));
      return out;
    }
    if (line) out.push(line);
    // A long unbroken word still needs to fit its card when it spans a line.
    while (g.measureText(word).width > width && out.length < maxLines - 1) {
      let prefix = "";
      for (const char of word) {
        if (g.measureText(prefix + char).width > width) break;
        prefix += char;
      }
      if (!prefix) break;
      out.push(prefix);
      word = word.slice(prefix.length);
    }
    if (g.measureText(word).width > width) {
      out.push(fit(g, [word, ...words.slice(i + 1)].join(" "), width, size, weight));
      return out;
    }
    line = word;
  }
  if (line) out.push(line);
  return out;
}

export type Write = { size: number; ink?: Ink; color?: string; weight?: number; align?: CanvasTextAlign; width?: number };

/** One line at `x`, its middle at `y`, cut to `width` if given. */
export function write(g: Ctx, value: string, x: number, y: number, style: Write) {
  const weight = style.weight ?? 700;
  const shown = style.width !== undefined ? fit(g, value, style.width, style.size, weight) : value;
  setType(g, style.size, weight);
  g.textAlign = style.align ?? "left";
  g.textBaseline = "middle";
  g.fillStyle = style.color ?? INKS[style.ink ?? "ink"];
  g.fillText(shown, x, y);
}

/** Wrapped lines, centred on `x` (or from it, by `align`), the block's middle at `y`. Returns the block's height. */
export function paragraph(g: Ctx, value: string, x: number, y: number, width: number, style: Write & { lines?: number; leading?: number }) {
  const weight = style.weight ?? 700;
  const rows = lines(g, value, width, style.size, style.lines ?? 3, weight);
  const step = Math.max(TYPE.min, style.size) * Math.max(uiPreferences.textScale, style.leading ?? 1.3);
  const top = y - ((rows.length - 1) * step) / 2;
  for (let i = 0; i < rows.length; i++) write(g, rows[i], x, top + i * step, { ...style, width: undefined });
  return rows.length * step;
}
