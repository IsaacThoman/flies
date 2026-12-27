// Kept for the inset canvases that bake their housing into a picture.
import { roundedRect } from "../draw.ts";
import { instrumentTheme } from "../instrument.ts";

export function frostedPane(g: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, radius: number) {
  roundedRect(g, x, y, w, h, radius);
  g.fillStyle = instrumentTheme(false).housing;
  g.fill();
}
