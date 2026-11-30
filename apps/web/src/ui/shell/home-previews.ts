import { TYPE, drawIcon, roundedRect, write } from "@fly/ui";
import type { IconId } from "@fly/ui";
import type { Seal } from "../../notebook/notebook.ts";
import { drawSealCount, drawSealedEnvelope, sealMomentIcon } from "../seals.ts";
import { STRINGS } from "../strings.ts";

export function homeIcon(g: CanvasRenderingContext2D, id: IconId, x: number, y: number, size: number) {
  g.save();
  g.translate(x, y);
  drawIcon(g, id, size);
  g.restore();
}

export function homePrint(g: CanvasRenderingContext2D, image: HTMLImageElement, w: number, h: number, caption = "") {
  const pad = 5;
  const width = w - 2 * pad;
  const height = h - (caption ? 21 : 2 * pad);
  const aspect = width / height;
  const sw = Math.min(image.naturalWidth, image.naturalHeight * aspect);
  const sh = Math.min(image.naturalHeight, image.naturalWidth / aspect);
  g.save();
  roundedRect(g, pad, pad, width, height, 7);
  g.clip();
  g.drawImage(image, (image.naturalWidth - sw) / 2, (image.naturalHeight - sh) / 2, sw, sh, pad, pad, width, height);
  g.restore();
  if (caption) write(g, caption, w / 2, h - 9, { size: TYPE.min, align: "center", width });
}

export function homeSeal(g: CanvasRenderingContext2D, w: number, h: number, seal: Seal) {
  drawSealedEnvelope(g, sealMomentIcon(seal), 6, 2, w - 12, h - 21);
  drawSealCount(g, seal, w / 2, h - 10);
}

export function homeRibbon(g: CanvasRenderingContext2D, w: number) {
  g.beginPath();
  g.moveTo(w - 41, 2);
  g.lineTo(w - 8, 2);
  g.quadraticCurveTo(w - 2, 2, w - 2, 8);
  g.lineTo(w - 2, 21);
  g.lineTo(w - 45, 21);
  g.lineTo(w - 40, 12);
  g.lineTo(w - 45, 2);
  g.closePath();
  g.fillStyle = "#086d80";
  g.fill();
  write(g, STRINGS.homeDaily.fresh, w - 22, 12, { size: TYPE.min, color: "#fff", align: "center", width: 40 });
}
