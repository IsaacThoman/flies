import { TYPE, drawIcon, roundedRect, write } from "@fly/ui";
import type { IconId } from "@fly/ui";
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

export function homeSeal(g: CanvasRenderingContext2D, w: number, h: number, progress: string) {
  const x = 5;
  const y = 5;
  const width = w - 2 * x;
  const height = h - 2 * y;
  const paper = g.createLinearGradient(0, y, 0, h);
  paper.addColorStop(0, "#fff7df");
  paper.addColorStop(1, "#e7c99c");
  roundedRect(g, x, y, width, height, 8);
  g.fillStyle = paper;
  g.fill();
  g.save();
  g.clip();
  g.beginPath();
  g.moveTo(x, y);
  g.lineTo(w / 2, y + height * 0.58);
  g.lineTo(w - x, y);
  g.closePath();
  g.fillStyle = "#fff8e5";
  g.fill();
  g.strokeStyle = "#d5b58d";
  g.stroke();
  g.restore();
  const lock = Math.min(24, (height - TYPE.min) * 0.8);
  homeIcon(g, "lock", w / 2 - lock / 2, y + (height - TYPE.min - lock) / 2, lock);
  write(g, progress, w / 2, y + height - TYPE.min / 2, { size: TYPE.min, align: "center", width });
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
