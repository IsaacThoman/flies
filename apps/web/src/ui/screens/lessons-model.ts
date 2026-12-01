import { SIZE } from "@fly/ui";
import { TV_FRAME } from "../../display.ts";
import type { Frame } from "../../display.ts";
import { LESSON_SMELLS, LESSONS_UNLOCK } from "../../lessons/catalog.ts";
import { sealOf } from "../../notebook/notebook.ts";
import type { NotebookDocument } from "../../notebook/notebook.ts";
import { safeRect, sheetHeight, sheetWidth } from "../layout.ts";

export type LessonReadiness = "ready" | "brain" | "table";

export function lessonsState(doc: NotebookDocument, ready: LessonReadiness) {
  const seal = sealOf(doc, LESSONS_UNLOCK);
  return { seal, ready, canStart: !seal && ready === "ready" };
}

export function lessonsLayout(frame: Frame, locked: boolean) {
  const safe = safeRect(frame);
  const portrait = safe.w < safe.h * 0.9;
  const short = !portrait && safe.h < 360;
  const narrow = portrait && safe.w < 285;
  const side = !portrait;
  // The TV's safe area is its title-safe area, already well in from the edge.
  const margin = narrow ? 4 : portrait || short || frame === TV_FRAME ? 8 : Math.min(36, safe.h * 0.075);
  const wide = short && safe.w < 500;
  const w = portrait ? Math.max(1, Math.min(368, safe.w - 2 * margin)) : wide ? safe.w - 2 * margin : sheetWidth(safe.w, margin, short ? 680 : 568);
  const columns = short && w >= 410 ? 2 : 1;
  const compact = short && (columns === 1 || safe.h < 280);
  const gap = compact ? 3 : portrait ? 5 : 7;
  const header = compact ? 42 : short ? 45 : portrait ? 49 : 65;
  const banner = locked ? 43 : 0;
  const legend = locked ? 0 : compact ? 18 : 24;
  const caption = locked ? 0 : compact ? 24 : 34;
  const footer = locked ? 60 : SIZE.target + (portrait ? 23 : 5);
  const rows = locked ? 0 : Math.ceil(LESSON_SMELLS.length / columns);
  const fixed = header + banner + legend + caption + footer + Math.max(0, rows - 1) * gap;
  const room = portrait ? Math.max(fixed + rows * SIZE.target, sheetHeight(safe.h, margin, Infinity)) : safe.h - 2 * margin;
  const row = rows ? Math.max(1, Math.min(portrait ? 42 : 48, Math.floor((room - fixed) / rows))) : 0;
  const h = fixed + rows * row;
  const x = safe.x + (side ? safe.w - w - margin : (safe.w - w) / 2);
  const y = safe.y + (portrait ? safe.h - h - margin : (safe.h - h) / 2);
  return { x, y, w, h, side, portrait, narrow, short, columns, rows, row, gap, header, banner, legend, caption, footer };
}
