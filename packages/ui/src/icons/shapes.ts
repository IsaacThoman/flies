import { roundedRect, TAU } from "../draw.ts";
import { WHITE } from "./palette.ts";
import type { Hue } from "./palette.ts";

export type Ctx = CanvasRenderingContext2D;
export type Painter = (g: Ctx) => void;

export function paint(g: Ctx, hue: Hue, width = 4.5, fill: string | CanvasGradient = hue.fill) {
  g.fillStyle = fill;
  g.fill();
  g.lineWidth = width;
  g.strokeStyle = hue.edge;
  g.stroke();
}

export function box(g: Ctx, hue: Hue, x: number, y: number, w: number, h: number, radius = 7) {
  roundedRect(g, x, y, w, h, radius);
  paint(g, hue);
}

export function oval(g: Ctx, hue: Hue, x: number, y: number, rx: number, ry = rx, tilt = 0) {
  g.beginPath();
  g.ellipse(x, y, rx, ry, tilt, 0, TAU);
  paint(g, hue);
}

function points(g: Ctx, xy: readonly number[]) {
  g.moveTo(xy[0], xy[1]);
  for (let i = 2; i < xy.length; i += 2) g.lineTo(xy[i], xy[i + 1]);
}

export function poly(g: Ctx, hue: Hue, xy: readonly number[]) {
  g.beginPath();
  points(g, xy);
  g.closePath();
  paint(g, hue);
}

export function stroke(g: Ctx, color: string, width: number) {
  g.strokeStyle = color;
  g.lineWidth = width;
  g.stroke();
}

export function line(g: Ctx, color: string, width: number, xy: readonly number[]) {
  g.beginPath();
  points(g, xy);
  stroke(g, color, width);
}

export function gloss(g: Ctx, x: number, y: number, rx = 6, ry = 2.8, tilt = -0.24) {
  g.beginPath();
  g.ellipse(x, y, rx, ry, tilt, 0, TAU);
  g.fillStyle = WHITE;
  g.fill();
}

export function inset(g: Ctx, x: number, y: number, scale: number, draw: Painter) {
  g.save();
  try {
    g.translate(x, y);
    g.scale(scale, scale);
    draw(g);
  } finally {
    g.restore();
  }
}
