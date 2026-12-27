// One frozen painting per selection. The holes in it show the nerve mesh,
// and its changing numbers and cursor are retained quads above it.

import { somaPlaces } from "@fly/fly";
import { instrumentFont, instrumentTheme, paintKeycap, uiPreferences } from "@fly/ui";
import { NERVES_VIEW } from "../nerves/panel.ts";
import type { Rect } from "../ui/layout.ts";
import { lettering } from "../ui/shell/plate.ts";
import { hatch } from "./ink.ts";
import { sampleX } from "./layout.ts";
import type { ReplayLayout } from "./layout.ts";
import type { Why } from "./pick.ts";
import { outputAt } from "./readings.ts";
import type { Level, Readings, Span } from "./readings.ts";
import { AT, SAMPLE_HZ } from "./recorder.ts";
import type { Clip } from "./recorder.ts";

type Context = CanvasRenderingContext2D;
const somata = somaPlaces();
const charcoal = instrumentTheme(true);

export function fromOnset(seconds: number) {
  return (seconds < -0.005 ? "−" : seconds > 0.005 ? "+" : "") + Math.abs(seconds).toFixed(2) + " s";
}

function text(g: Context, word: string, x: number, y: number, size: number, color: string, width: number, align: CanvasTextAlign = "left", mono = false, weight: 500 | 600 = 500) {
  lettering(g, word, x, y, width, color, size, weight, align, mono);
}

function solid(g: Context, x: number, y: number, w: number, h: number, r: number, color: string) {
  g.beginPath();
  g.roundRect(x, y, w, h, r);
  g.fillStyle = color;
  g.fill();
}

function anatomy(g: Context, layout: ReplayLayout, readings: Readings) {
  const { picture: p, scale } = layout;
  solid(g, p.x - 5, p.y - 5, p.w + 10, p.h + 10, 9, charcoal.housing);
  g.clearRect(p.x, p.y, p.w, p.h);
  g.save();
  g.beginPath();
  g.rect(p.x, p.y, p.w, p.h);
  g.clip();
  // Only ring a group with a measured readout. A stand-in can report the
  // command and omit its neural data altogether.
  for (const row of readings.rows) {
    if (row.kind !== "rate" || readings.part >= 0) continue;
    const points = somata[row.field - AT.rates].points;
    const margin = Math.max(1.5, Math.min(5, p.w * 0.04));
    // The 26 DNg12 somata project onto two tiny clusters. Individual
    // outlines would fill them in even when the recorded rate was zero.
    g.beginPath();
    for (let side = 0; side < 2; side++) {
      let left = Infinity, right = -Infinity, top = Infinity, bottom = -Infinity;
      for (const [sx, sz] of points) {
        if ((sx < 0 ? 0 : 1) !== side) continue;
        const x = p.x + p.w / 2 - sx * scale, y = p.y + (NERVES_VIEW.top - sz) * scale;
        left = Math.min(left, x);
        right = Math.max(right, x);
        top = Math.min(top, y);
        bottom = Math.max(bottom, y);
      }
      if (left > right) continue;
      const y = (top + bottom) / 2;
      g.moveTo(right + margin, y);
      g.ellipse((left + right) / 2, y, (right - left) / 2 + margin, (bottom - top) / 2 + margin, 0, 0, 2 * Math.PI);
    }
    g.strokeStyle = charcoal.housing;
    g.lineWidth = 2.5;
    g.stroke();
    g.strokeStyle = charcoal[row.ink];
    g.lineWidth = 1;
    g.stroke();
  }
  g.restore();
}

function skip(g: Context, button: Rect, forward: boolean, enabled: boolean, ink: string) {
  g.save();
  g.translate(button.x + button.w / 2, button.y + button.h / 2);
  if (!forward) g.scale(-1, 1);
  g.globalAlpha = enabled ? 1 : 0.22;
  g.fillStyle = ink;
  g.beginPath();
  g.moveTo(-7, -7);
  g.lineTo(4, 0);
  g.lineTo(-7, 7);
  g.closePath();
  g.fill();
  solid(g, 5, -7, 2.5, 14, 1, ink);
  g.restore();
}

function controls(g: Context, layout: ReplayLayout, night: boolean, index: number, count: number, playable: boolean) {
  const { close, prev, play, next, bounds: { w }, pad } = layout;
  const t = instrumentTheme(night);
  const x = close.x + close.w / 2, y = close.y + close.h / 2;
  g.lineCap = "round";
  g.beginPath();
  g.moveTo(x - 6, y - 6);
  g.lineTo(x + 6, y + 6);
  g.moveTo(x + 6, y - 6);
  g.lineTo(x - 6, y + 6);
  g.strokeStyle = t.ink;
  g.lineWidth = 2.3;
  g.stroke();
  if (!playable && count <= 1) return;
  const cy = play.y + play.h / 2;
  if (count > 1) {
    skip(g, prev, false, index > 0, t.ink);
    skip(g, next, true, index + 1 < count, t.ink);
    text(g, (index + 1) + "/" + count, w - pad, cy, 14, t.soft, w - pad - next.x - next.w / 2 - 12, "right", true);
  }
  if (playable) {
    text(g, "¼×", pad, cy, 16, t.soft, 40, "left", true);
    paintKeycap(g, play.x + 1, cy - 17, play.w - 2, 34, night, true);
  }
}

export function chartBox(layout: ReplayLayout, readings: Readings) {
  const { field, track, stacked, compact, titleX } = layout;
  const { rows } = readings;
  const bottom = track.y - (readings.hatched ? 36 : 14);
  const top = field.y + 1;
  const step = (bottom - top) / Math.max(1, rows.length);
  const scale = uiPreferences.textScale;
  // In a five-row flight recording the flat bars can spare more room for
  // the sensory and neural curves, and for the words identifying them.
  let curves = 0, rates = 0;
  for (const row of rows) {
    if ("field" in row) curves++;
    if (row.kind === "rate") rates++;
  }
  const barH = curves && step < 33 * scale ? Math.min(21 * scale, step) : step;
  const levelH = curves ? (bottom - top - barH * (rows.length - curves)) / curves : step;
  const rateSize = Math.min(compact ? 16 : 20, (levelH - 1) / scale);
  // A short landscape phone has only one line per row. Name the first
  // measured group in the space beside the heading instead.
  const group = readings.part < 0 && !stacked && levelH < 30 * scale ? rows.find((row) => row.kind === "rate") : undefined;
  const rateStep = Math.min(22 * scale, field.y / 4);
  const titleY = stacked && rates ? (field.y - rates * rateStep - 6) / 2 : field.y / 2;
  const rateLeft = stacked ? titleX + (field.x + field.w - titleX) / 2 : track.x + track.w;
  let at = top, headerY = titleY + 8;
  const lines = rows.map((row) => {
    const h = "field" in row ? levelH : barH, y = at + h / 2;
    at += h;
    if (stacked && row.kind === "rate") headerY += rateStep;
    return { y, h, roles: h >= 30 * scale, rateY: stacked ? headerY : y };
  });
  return { top, bottom, lines, rateSize, rateLeft, titleY, group };
}

export type ChartBox = ReturnType<typeof chartBox>;

/** Half a sample to either side of its centre, clipped to the recording. */
function cellX(track: Rect, why: Why, index: number) {
  if (index <= why.from) return track.x;
  if (index >= why.to) return track.x + track.w;
  return sampleX(track, why, index - 0.5);
}

function spans(g: Context, clip: Clip, why: Why, row: Span, track: Rect, y: number, ink: string) {
  let start = why.from, prev = 0;
  for (let i = why.from; i <= why.to; i++) {
    const kind = i === why.to ? 0 : row.kind === "tool" ? +(clip.at(i, AT.input) === row.tool) : outputAt(clip, i, row.mask);
    if (kind === prev) continue;
    const x = cellX(track, why, start), w = cellX(track, why, i) - x;
    if (prev === 2) hatch(g, x, y - 5, w, 10, ink);
    if (prev === 1) solid(g, x, y - 5, w, 10, Math.min(1.6, w / 2), ink);
    prev = kind;
    start = i;
  }
}

/** Filled steps follow recorded sample values. The full-scale limit is a
 * property of the neuron group, so a quiet clip stays quiet. */
function levels(g: Context, clip: Clip, why: Why, row: Level, track: Rect, y: number, h: number, ink: string) {
  const base = y + h / 2;
  g.beginPath();
  g.moveTo(track.x, base);
  let previous = base;
  for (let i = why.from; i < why.to; i++) {
    const next = base - Math.min(1, Math.max(0, clip.at(i, row.field) / row.full)) * h;
    if (next === previous) continue;
    const x = cellX(track, why, i);
    g.lineTo(x, previous);
    g.lineTo(x, next);
    previous = next;
  }
  g.lineTo(track.x + track.w, previous);
  g.lineTo(track.x + track.w, base);
  g.closePath();
  g.fillStyle = ink;
  g.fill();
}

function legend(g: Context, field: Rect, y: number, ink: string) {
  g.font = instrumentFont(14);
  const a = g.measureText("Brain").width, b = g.measureText("Body").width;
  const x = field.x + (field.w - a - b - 54) / 2, next = x + 35 + a;
  solid(g, x, y - 4, 14, 8, 1.5, ink);
  text(g, "Brain", x + 19, y, 14, ink, a + 1);
  hatch(g, next, y - 4, 14, 8, ink);
  text(g, "Body", next + 19, y, 14, ink, b + 1);
}

export function drawChart(g: Context, layout: ReplayLayout, box: ChartBox, clip: Clip, why: Why, readings: Readings, night: boolean, index: number, count: number) {
  const t = instrumentTheme(night);
  const { bounds: { w, h }, field, titleX, compact, close, track, stacked } = layout;
  const { titleY, rateLeft, group } = box;
  const playable = why.to - why.from > 1;
  const right = field.x + field.w;
  const labels = track.x - field.x - 6, figures = right - rateLeft - 6;
  solid(g, 0, 0, w, h, 16, night ? "#151619" : "#BCB6AC");
  solid(g, 0, 0, w, h - 1.5, 16, night ? "#484B50" : "#FFFCF6");
  solid(g, 0, 1, w, h - 2.5, 16, t.housing);
  let titleWidth = (titleY >= close.y + close.h + 14 ? w - layout.pad : close.x) - titleX;
  if (group) {
    text(g, group.name, close.x, titleY, 14, t[group.ink], titleWidth / 2, "right");
    titleWidth = titleWidth / 2 - 8;
  }
  text(g, readings.title, titleX, titleY, compact ? 23 : 28, t.ink, titleWidth, "left", false, 600);
  anatomy(g, layout, readings);
  controls(g, layout, night, index, count, playable);

  if (!readings.rows.length) {
    text(g, clip.length ? "No recent events" : "No recording yet", field.x + field.w / 2, (box.top + box.bottom) / 2, 18, t.soft, field.w, "center");
  }
  for (let j = 0; j < readings.rows.length; j++) {
    const row = readings.rows[j], ink = t[row.ink];
    const { y, h, rateY, roles } = box.lines[j];
    const rowSize = Math.min(compact ? 16 : 18, (h - 1) / uiPreferences.textScale);
    const graphH = Math.min(27, h * 0.74);
    if (roles) {
      text(g, row.role, field.x, y - 9 * uiPreferences.textScale, 14, t.soft, labels);
    }
    text(g, row.label, field.x, y + (roles ? 7 * uiPreferences.textScale : 0), rowSize, ink, labels);
    const level = "full" in row;
    g.globalAlpha = 0.16;
    g.fillStyle = ink;
    g.fillRect(track.x, y + (level ? graphH / 2 - 1 : -0.5), track.w, 1);
    g.globalAlpha = 1;
    if (level) levels(g, clip, why, row, track, y, graphH, ink);
    else spans(g, clip, why, row, track, y, ink);
    if (row.kind === "rate") {
      if (stacked) text(g, row.label, titleX, rateY, 16, ink, rateLeft - titleX);
      text(g, "Hz", right, rateY, 14, ink, figures, "right", true);
    }
  }
  if (readings.hatched) legend(g, field, track.y - 20, t.output);
  if (!playable) return;

  const offset = why.onset >= 0 ? why.onset : why.from;
  const axisY = track.y + (stacked ? 18 : 1);
  const start = stacked ? Math.min(track.x, right - 126 * uiPreferences.textScale) : field.x;
  text(g, fromOnset((why.from - offset) / SAMPLE_HZ), start, axisY, 14, t.soft, stacked ? (right - start) / 2 : labels - 3, "left", true);
  text(g, fromOnset((why.to - 1 - offset) / SAMPLE_HZ), right, axisY, 14, t.soft, stacked ? (right - start) / 2 : figures - 3, "right", true);
  g.globalAlpha = 0.4;
  solid(g, track.x, track.y, track.w, track.h, 1, t.soft);
  g.globalAlpha = 1;
  if (why.onset >= 0) {
    const x = sampleX(track, why, why.onset);
    solid(g, x - 1, track.y - 4, 2, 10, 1, why.action ? t.output : t.input);
  }
}
