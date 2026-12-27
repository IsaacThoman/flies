import type { Quad, Rgb } from "@fly/ui";

export function rgb(hex: string): Rgb {
  const n = Number.parseInt(hex.slice(1), 16);
  return [(n >> 16) / 255, ((n >> 8) & 255) / 255, (n & 255) / 255];
}

export function tint(quad: Quad, color: Rgb) {
  quad.tint(color[0], color[1], color[2]);
}

/** A little ground under the ink keeps a one-sample hatch visible between stripes. */
export const PITCH = 6 * Math.SQRT2;
export function hatch(g: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, color: string) {
  g.save();
  g.beginPath();
  g.rect(x, y, w, h);
  g.clip();
  g.fillStyle = g.strokeStyle = color;
  g.globalAlpha = 0.2;
  g.fillRect(x, y, w, h);
  g.globalAlpha = 1;
  g.lineWidth = 2;
  g.beginPath();
  for (let i = x - h; i < x + w; i += PITCH) {
    g.moveTo(i - 1, y + h + 1);
    g.lineTo(i + h + 1, y - 1);
  }
  g.stroke();
  g.restore();
}
