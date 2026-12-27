import { instrumentFont, instrumentTheme } from "@fly/ui";
import type { EyesLayout } from "../eyes/map.ts";

/** A narrow, cached strip shared by both maps. It never needs the changing light values. */
export function drawEyesLabels(g: CanvasRenderingContext2D, layout: EyesLayout, pictureOnly: boolean) {
  const theme = instrumentTheme(true);
  const { span, labelApart, row, caption } = layout;
  g.textAlign = "center";
  g.textBaseline = "middle";
  g.font = instrumentFont(16, 600);
  g.fillStyle = theme.ink;
  g.fillText("Left", (span - labelApart) / 2, row / 2);
  g.fillText("Right", (span + labelApart) / 2, row / 2);
  if (pictureOnly) {
    g.font = instrumentFont(14);
    g.fillStyle = theme.soft;
    g.fillText("Picture only", span / 2, caption === row ? row / 2 : (caption + row) / 2);
  }
}
