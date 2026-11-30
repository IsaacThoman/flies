import { QuadKind } from "@fly/ui";
import type { Quad } from "@fly/ui";
import type { Frame } from "../src/display.ts";
import { safeRect } from "../src/ui/layout.ts";
import type { Rect } from "../src/ui/layout.ts";

export type DrawnQuad = Pick<Quad, "kind" | "culled" | "wOpacity" | "wa" | "wb" | "wc" | "wd" | "wx" | "wy" | "w" | "h" | "cx0" | "cy0" | "cx1" | "cy1"> & { name: string };

export function outsideSafe(rect: Rect, frame: Frame): boolean {
  const a = safeRect(frame);
  return !(rect.x >= a.x - 0.5 && rect.y >= a.y - 0.5
    && rect.x + rect.w <= a.x + a.w + 0.5 && rect.y + rect.h <= a.y + a.h + 0.5);
}

export function quadOverflows(quads: DrawnQuad[], frame: Frame) {
  const failures: { name: string; rect: Rect }[] = [];
  let checked = 0;
  for (const q of quads) {
    if (q.culled || q.wOpacity < 0.05 || q.w <= 0 || q.h <= 0 || q.kind === QuadKind.group) continue;
    // The legacy canvas spans the viewport. Its HUD and lens geometry is checked separately.
    if (q.name === "legacy overlay" || q.name === "photo:vignette") continue;
    if (q.kind === QuadKind.scrim && q.w === frame.design.width && q.h === frame.design.height) continue;
    // Match the renderer's transform and clip. Shadows and glints extend beyond the layout rectangle.
    const ax = q.wa * q.w, bx = q.wc * q.h;
    const ay = q.wb * q.w, by = q.wd * q.h;
    const x = Math.max(q.cx0, q.wx + Math.min(0, ax) + Math.min(0, bx));
    const y = Math.max(q.cy0, q.wy + Math.min(0, ay) + Math.min(0, by));
    const right = Math.min(q.cx1, q.wx + Math.max(0, ax) + Math.max(0, bx));
    const bottom = Math.min(q.cy1, q.wy + Math.max(0, ay) + Math.max(0, by));
    if (right <= x || bottom <= y) continue;
    checked++;
    const rect = { x, y, w: right - x, h: bottom - y };
    if (outsideSafe(rect, frame)) failures.push({ name: q.name, rect });
  }
  return { checked, failures };
}
