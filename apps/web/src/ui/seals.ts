import { TYPE, drawIcon, measure, roundedRect, write } from "@fly/ui";
import type { IconId } from "@fly/ui";
import type { Seal } from "../notebook/notebook.ts";
import { entryIcon, momentLabel } from "./screens/notebook-model.ts";
import { STRINGS } from "./strings.ts";

export const sealMomentIcon = (seal: Seal): IconId => seal.moment ? entryIcon(seal.moment) : "lock";
export const sealCount = ({ have, count }: Seal) => STRINGS.notebook.count(have, count);
export const sealProgress = ({ have, count }: Seal) => STRINGS.seals.progress(have, count);
/** The moments that open a seal, in words: the one to set up, then one a watcher can see. */
export const sealMoments = ({ moment, watching }: Seal) =>
  [moment, watching !== moment ? watching : undefined].flatMap((entry) => entry ? [momentLabel(entry)] : []).join(` ${STRINGS.seals.or} `);
export const sealDescription = (seal: Seal) => STRINGS.seals.description(sealMoments(seal), seal.count, seal.have);

export function sealIcon(g: CanvasRenderingContext2D, icon: IconId, x: number, y: number, size: number) {
  g.save();
  g.translate(x - size / 2, y - size / 2);
  drawIcon(g, icon, size);
  g.restore();
}

export function waxSeal(g: CanvasRenderingContext2D, icon: IconId, x: number, y: number, d: number, colour = "#80c9c1") {
  const wax = g.createLinearGradient(0, y - d / 2, 0, y + d / 2);
  wax.addColorStop(0, "rgba(255,255,255,0.55)");
  wax.addColorStop(0.51, "rgba(255,255,255,0)");
  wax.addColorStop(1, "rgba(29,34,54,0.28)");
  g.beginPath();
  g.arc(x, y, d / 2, 0, Math.PI * 2);
  g.fillStyle = colour;
  g.fill();
  g.fillStyle = wax;
  g.fill();
  g.strokeStyle = "rgba(41,79,92,0.26)";
  g.stroke();
  g.beginPath();
  g.arc(x, y, d * 0.40, 0, Math.PI * 2);
  g.strokeStyle = "rgba(255,255,255,0.70)";
  g.stroke();
  sealIcon(g, icon, x, y, d * 0.68);
}

/** The count route, centred on x. Beside a moment it reads "or n/N": either one opens the seal, never both. */
export function sealCountWidth(g: CanvasRenderingContext2D, seal: Seal) {
  const or = seal.moment ? measure(g, `${STRINGS.seals.or} `, TYPE.min) : 0;
  return or + measure(g, sealCount(seal), TYPE.min) + 22;
}

export function drawSealCount(g: CanvasRenderingContext2D, seal: Seal, x: number, y: number) {
  const text = sealCount(seal);
  let left = x - sealCountWidth(g, seal) / 2;
  if (seal.moment) {
    write(g, STRINGS.seals.or, left, y, { size: TYPE.min, ink: "soft" });
    left += measure(g, `${STRINGS.seals.or} `, TYPE.min);
  }
  sealIcon(g, "home-notebook", left + 9, y, 18);
  write(g, text, left + 22, y, { size: TYPE.min, ink: "soft" });
}

export function drawSealedEnvelope(g: CanvasRenderingContext2D, icon: IconId, x: number, y: number, w: number, h: number) {
  g.save();
  g.translate(x, y);
  const paper = g.createLinearGradient(0, 0, 0, h);
  paper.addColorStop(0, "#fff8e5");
  paper.addColorStop(1, "#eccfa1");
  roundedRect(g, 0, 0, w, h, Math.min(8, h / 6));
  g.fillStyle = paper;
  g.fill();
  g.strokeStyle = "#c7a47c";
  g.stroke();
  g.clip();
  g.beginPath();
  g.moveTo(0, h);
  g.lineTo(w / 2, h * 0.48);
  g.lineTo(w, h);
  g.moveTo(0, 0);
  g.lineTo(w / 2, h * 0.52);
  g.lineTo(w, 0);
  g.stroke();
  waxSeal(g, icon, w / 2, h * 0.52, h * 0.82, "#e8bd88");
  g.restore();
}
