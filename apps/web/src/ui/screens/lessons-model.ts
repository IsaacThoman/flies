import { TV_FRAME } from "../../display.ts";
import type { Frame } from "../../display.ts";
import { LESSON_SMELLS, LESSONS_SIGHTINGS } from "../../lessons/catalog.ts";
import { safeRect } from "../layout.ts";

export type LessonReadiness = "ready" | "brain" | "table";

export function lessonsState(unlocked: boolean, ready: LessonReadiness) {
  return { locked: unlocked ? "" : String(LESSONS_SIGHTINGS), ready, canStart: unlocked && ready === "ready" };
}

export function lessonsLayout(frame: Frame, locked: boolean) {
  const safe = safeRect(frame);
  const portrait = safe.w < safe.h * 0.9;
  const short = !portrait && safe.h < 360 && safe.w >= 560;
  const narrow = portrait && safe.w < 285;
  const side = frame !== TV_FRAME && !portrait && safe.h >= 360 && safe.w >= 640;
  const margin = narrow ? 4 : portrait || short ? 8 : Math.min(36, safe.h * 0.075);
  const width = short ? 680 : portrait ? 368 : side ? Math.min(568, safe.w - 224) : 568;
  const w = Math.max(1, Math.min(width, safe.w - 2 * margin));
  const gap = portrait ? 5 : 7;
  const header = short ? 45 : portrait ? 49 : 65;
  const banner = locked ? 43 : 0;
  const legend = locked ? 0 : 24;
  const footer = locked ? 60 : 35;
  const columns = short ? 2 : 1;
  const rows = locked ? 0 : Math.ceil(LESSON_SMELLS.length / columns);
  const fixed = header + banner + legend + footer + Math.max(0, rows - 1) * gap;
  const row = rows ? Math.max(1, Math.min(portrait ? 42 : 48, Math.floor((safe.h - 2 * margin - fixed) / rows))) : 0;
  const h = fixed + rows * row;
  const x = safe.x + (side ? safe.w - w - margin : (safe.w - w) / 2);
  const y = safe.y + (portrait ? safe.h - h - margin : (safe.h - h) / 2);
  return { x, y, w, h, side, portrait, narrow, short, columns, rows, row, gap, header, banner, legend, footer };
}
