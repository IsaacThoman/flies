import { CHAPTER_COLOR, TYPE, drawIcon, roundedRect, write } from "@fly/ui";
import type { IconId } from "@fly/ui";
import type { Chapter } from "../../notebook/catalog.ts";
import type { Seal } from "../../notebook/notebook.ts";
import { drawSealCount, drawSealedEnvelope, sealCountWidth, sealIcon, sealMomentIcon } from "../seals.ts";
import { unlock } from "../unlock.ts";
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

/** A sealed tile: the envelope wears what it holds, and under it the moment that opens it, or the count. */
export function homeSeal(g: CanvasRenderingContext2D, w: number, h: number, seal: Seal) {
  drawSealedEnvelope(g, unlock(seal.id).icon, 6, 2, w - 12, h - 21);
  const route = sealCountWidth(g, seal);
  // A narrow tile keeps the count alone: the moment is named where there is room, on the Lessons screen and in the Notebook.
  if (!seal.moment || route + 24 > w - 8) {
    drawSealCount(g, { ...seal, moment: undefined }, w / 2, h - 10);
    return;
  }
  sealIcon(g, sealMomentIcon(seal), w / 2 - route / 2 - 1, h - 10, 18);
  drawSealCount(g, seal, w / 2 + 10, h - 10);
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

/** The next envelope on the road, on one line: what it holds, its name, the moment that opens it, or the count. */
export function homeNext(g: CanvasRenderingContext2D, w: number, h: number, seal: Seal) {
  const { name, icon } = unlock(seal.id);
  const y = h / 2;
  // Clear of the Try button's focus ring beside it.
  const right = w - 10;
  drawSealedEnvelope(g, icon, 0, y - 12, 38, 24);
  const route = sealCountWidth(g, seal);
  const momentX = right - route - 14;
  // Where the name would be cut short, the envelope's own picture says what it holds.
  if (momentX - 62 >= 80) write(g, name, 46, y, { size: TYPE.min, width: momentX - 62 });
  if (seal.moment) sealIcon(g, sealMomentIcon(seal), momentX, y, 22);
  drawSealCount(g, seal, right - route / 2, y);
}

const CHAPTER_IDS = new Map(Object.entries(STRINGS.chapters).map(([id, name]) => [name as string, id as keyof typeof CHAPTER_COLOR]));

/** A chapter's colour as a sprite tint, a little deeper so a silhouette still reads as a shape. */
export function chapterTint(chapter: Chapter): [number, number, number] {
  const hex = CHAPTER_COLOR[CHAPTER_IDS.get(chapter) ?? "meals"];
  const channel = (i: number) => parseInt(hex.slice(1 + 2 * i, 3 + 2 * i), 16) / 255 * 0.82;
  return [channel(0), channel(1), channel(2)];
}
