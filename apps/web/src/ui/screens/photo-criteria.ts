import { COLOR, TYPE, drawIcon, roundedRect, write } from "@fly/ui";
import type { IconId } from "@fly/ui";
import type { FramingScore } from "../../journal/framing.ts";
import { STRINGS } from "../strings.ts";
import { printCriteria } from "./album-model.ts";

const WORDS = STRINGS.album;
const CRITERIA: readonly IconId[] = ["frame-whole", "frame-close", "home-fly", "view-eyes", "sparkle"];

export function drawPrintCriteria(g: CanvasRenderingContext2D, w: number, h: number, score: FramingScore) {
  const values = printCriteria(score);
  const column = w / values.length;
  const d = h <= 30 ? 15 : 20;
  const iconsOnly = column < 36;
  const top = iconsOnly ? 3 : 0;
  const y = top + d + (h <= 30 ? 0 : 2);
  for (let i = 0; i < values.length; i++) {
    const cx = column * (i + 0.5);
    g.save();
    g.translate(cx - d / 2, top);
    drawIcon(g, CRITERIA[i], d);
    g.restore();
    const bar = Math.min(32, column - 6);
    roundedRect(g, cx - bar / 2, y, bar, 3, 1.5);
    g.fillStyle = COLOR.hairline;
    g.fill();
    if (values[i] > 0) {
      roundedRect(g, cx - bar / 2, y, bar * values[i], 3, 1.5);
      g.fillStyle = COLOR.goldDeep;
      g.fill();
    }
    if (!iconsOnly) write(g, (column < 44 ? WORDS.compactCriteria : WORDS.criteria)[i], cx, h - 6, { size: TYPE.min, ink: "soft", align: "center", width: column });
  }
}
