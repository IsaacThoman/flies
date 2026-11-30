// The kit's frosted glass for a canvas baked into a picture's own draw.
import { roundedRect } from "../draw.ts";
import { COLOR, GLASS, cssOf } from "./tokens.ts";

export function frostedPane(g: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, radius: number) {
  const body = g.createLinearGradient(0, y, 0, y + h);
  body.addColorStop(0, "rgba(252, 254, 255, 0.97)");
  body.addColorStop(0.5, cssOf(GLASS.body, 0.94));
  body.addColorStop(1, "rgba(230, 245, 254, 0.94)");
  roundedRect(g, x, y, w, h, radius);
  g.fillStyle = body;
  g.fill();
  g.strokeStyle = COLOR.rim;
  g.lineWidth = 1;
  g.stroke();

  const gloss = g.createLinearGradient(0, y + 2, 0, y + h * 0.46);
  gloss.addColorStop(0, "rgba(255, 255, 255, 0.72)");
  gloss.addColorStop(1, "rgba(255, 255, 255, 0)");
  roundedRect(g, x + 2, y + 2, w - 4, h * 0.46, radius - 2);
  g.fillStyle = gloss;
  g.fill();
}
