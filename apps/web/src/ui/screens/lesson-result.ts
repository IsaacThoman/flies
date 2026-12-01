// A lesson's end (docs/design.md, "Lessons"): the smell's memory card rises,
// first as it was when the lesson began, then filling from the brain's own
// synapses as they are now, before and after side by side. The one line of
// explanation is the fly book's: "Smell-linked wiring changes." Smells that
// share Kenyon cells with it move too, and those that did are shown under it,
// smaller. A change too small to see says so, and none
// says there was none. Nothing here says what the fly will do next. Until
// the brain has answered, the card can't be put away: what it is waiting
// for is the point of the lesson.

import { Button, Panel, SPACE, Sparkle, TYPE, slideIn, write } from "@fly/ui";
import type { Card, Kit, Sprite } from "@fly/ui";
import type { RemoteButton } from "@fly/contracts";
import type { Frame } from "../../display.ts";
import { LESSON_SMELLS } from "../../lessons/catalog.ts";
import type { LessonRun } from "../../lessons/run.ts";
import type { SmellMemoryReading } from "../../smell-memory.ts";
import { KitScreen } from "../shell/screen.ts";
import { safeRect, sheetWidth } from "../layout.ts";
import { SmellRow, roundedSmellPercent, smellRowGauges } from "../smell-row.ts";
import { STRINGS } from "../strings.ts";
import type { Shell } from "./types.ts";

const WORDS = STRINGS.lesson;
/** Below this many points of the taught reading, the change is called tiny. */
export const TINY = 0.01;
/** Another smell is shown as having moved from this many points. */
export const MOVED = 0.005;
/** Every other smell can move: at most four are shown. */
const MOST_LINKED = 4;
const ROW = 46;
const SMALL_ROW = 38;
/** Room under the smell's row for what the reading is doing (being read, a tiny change, none), kept whether or not it shows so nothing moves when it does. */
const STATUS = 38;
const LEGEND = 18;
const PAIRINGS = 22;

function pairingSummary(run: LessonRun) {
  const { progress, goal, ended } = run.objective;
  const count = run.kind === "fright" ? WORDS.ballProgress(progress, goal) : WORDS.sugarProgress(progress, goal);
  return ended === "time" ? `${WORDS.timeUp} · ${count}` : count;
}

/** How much the taught group's reading moved, in its own units (0 to 1), or null without both readings. */
export function taughtChange(run: Pick<LessonRun, "kind" | "reading">): number | null {
  const before = run.reading("before"), after = run.reading("after");
  const key = run.kind === "sweet" ? "sweet" : "fright";
  const a = before?.[key], b = after?.[key];
  return a == null || b == null ? null : b - a;
}

/** A small change can remain visible even when the rounded numbers agree. */
export function changeWords(change: number | null): string | null {
  if (change === null) return null;
  if (change === 0) return WORDS.none;
  if (Math.abs(change) >= TINY) return null;
  return WORDS.tiny;
}

/** The other smells whose reading moved, most first. */
export function movedWith(smell: string, before: readonly SmellMemoryReading[] | null | undefined, after: readonly SmellMemoryReading[] | null | undefined) {
  if (!before || !after) return [];
  const moved: { smell: string; by: number }[] = [];
  for (const b of after) {
    if (b.smell === smell) continue;
    const a = before.find((r) => r.smell === b.smell);
    const by = Math.max(Math.abs((b.sweet ?? 0) - (a?.sweet ?? 0)), Math.abs((b.fright ?? 0) - (a?.fright ?? 0)));
    if (by >= MOVED) moved.push({ smell: b.smell, by });
  }
  return moved.sort((x, y) => y.by - x.by).slice(0, MOST_LINKED).map((m) => m.smell);
}

/** Where the card goes: at the side on a wide screen, so the fly stays in view beside it; low on a phone held upright, in reach of a thumb. */
export function lessonResultLayout(frame: Frame) {
  const a = safeRect(frame);
  const upright = a.w < a.h * 0.9;
  const margin = frame.coarse ? 10 : Math.min(40, a.w * 0.04);
  const w = upright ? Math.max(1, a.w - 2 * margin) : sheetWidth(a.w, margin, 440);
  const x = upright ? a.x + (a.w - w) / 2 : a.x + a.w - w - margin;
  return { a, upright, margin, w, x, side: !upright };
}

export interface LessonResultHost {
  /** The lesson shown, while there is one. */
  readonly lesson: LessonRun | null;
  /** The same lesson again. */
  again(): void;
}

export class LessonResultScreen extends KitScreen {
  readonly id = "lesson" as const;
  readonly #host: LessonResultHost;
  readonly #panel: Panel;
  readonly #icon: Sprite;
  readonly #kindIcon: Sprite;
  readonly #plus: Card;
  /** The lesson came to its end, rather than running out of time or being stopped. */
  readonly #complete: Sprite;
  readonly #legend: Card;
  readonly #pairings: Card;
  readonly #rows: Map<string, SmellRow> = new Map();
  readonly #also: Card;
  readonly #note: Card;
  readonly #status: Card;
  #statusText: string = WORDS.reading;
  readonly #again: Button;
  readonly #done: Button;
  readonly #sparkle: Sparkle;
  #run: LessonRun | null = null;
  /** What it shows: the readings at the start alone, or both. */
  #shown: "none" | "before" | "after" = "none";
  #linked: string[] = [];
  #frame: Frame | null = null;

  constructor(shell: Shell, kit: Kit, host: LessonResultHost) {
    super(shell, kit, "lesson");
    this.#host = host;
    this.#panel = new Panel(this.surface, "panel", { radius: 22 });
    const pane = this.#panel.root;
    const layer = kit.layer;
    this.#icon = layer.sprite(kit.icon("food-banana"), pane);
    this.#kindIcon = layer.sprite(kit.icon("food-sugar"), pane);
    // The lesson as the strip showed it: the smell, plus sugar or the ball.
    this.#plus = layer.card("lesson:plus", 18, 40, (g, w, h) => write(g, "+", w / 2, h / 2, { size: TYPE.heading, ink: "soft", align: "center" }), pane);
    this.#complete = layer.sprite(kit.icon("check"), pane);
    this.#pairings = layer.card("lesson:pairings", 1, 1, (g, w, h) =>
      write(g, this.#run ? pairingSummary(this.#run) : "", w / 2, h / 2, { size: TYPE.min, align: "center", width: w }), pane);
    this.#pairings.hittable = false;
    // Over the gauges of the rows under it, wherever those put them, in the fly book's words.
    this.#legend = layer.card("lesson:legend", 1, 1, (g, w, h) => {
      const { name, gauge } = smellRowGauges(w, ROW, true);
      write(g, STRINGS.flyBook.sweet, name + gauge / 2, h / 2, { size: TYPE.min, ink: "soft", align: "center", width: gauge });
      write(g, STRINGS.lessons.ball, name + gauge * 1.5, h / 2, { size: TYPE.min, ink: "soft", align: "center", width: gauge });
    }, pane);
    this.#plus.hittable = this.#legend.hittable = false;
    for (const smell of LESSON_SMELLS) {
      const row = new SmellRow(this.surface, `lesson-row:${smell.smell}`, smell, pane, STRINGS.lessons.ball);
      row.root.visible = false;
      this.#rows.set(smell.smell, row);
    }
    this.#also = layer.card("lesson:also", 1, 1, (g, w, h) => write(g, WORDS.linked, 0, h / 2, { size: TYPE.min, ink: "soft", width: w }), pane);
    this.#note = layer.card("lesson:note", 1, 1, (g, w, h) => write(g, w < 212 ? STRINGS.memoryWiringShort : STRINGS.memoryWiring, w / 2, h / 2, { size: w < 235 ? TYPE.min : TYPE.caption, ink: "soft", align: "center", width: w }), pane);
    this.#also.hittable = this.#note.hittable = false;
    this.#status = layer.card("lesson:status", 1, 1, (g, w, h) =>
      write(g, this.#statusText, w / 2, h / 2, { size: TYPE.label, align: "center", ink: "soft", width: w }), pane);
    this.#status.hittable = false;
    this.#again = new Button(this.surface, "lesson-again", { label: WORDS.again }, pane);
    this.#again.onActivate = () => host.again();
    this.#done = new Button(this.surface, "lesson-done", { label: WORDS.done, primary: true, labelSize: TYPE.caption }, pane);
    this.#done.onActivate = () => shell.back();
    this.#sparkle = new Sparkle(kit, pane, 10);
  }

  override enter() {
    this.#run = null;
    this.#shown = "none";
    this.#sync();
    this.surface.focusOn(this.#done);
    this.surface.showFocus(!!this.shell.glyphs);
    slideIn(this.#panel.root, 0, 40);
  }

  layout(frame: Frame) {
    this.#frame = frame;
    const { a, upright, margin, w, x } = lessonResultLayout(frame);
    const linked = this.#linked.length;
    const room = a.h - 2 * margin;
    const full = 58 + PAIRINGS + LEGEND + ROW + STATUS + (linked ? 22 + linked * (SMALL_ROW + 6) : 0) + 34 + 62;
    const compact = !upright && full > room;
    const columns = compact && linked > 1 ? 2 : 1;
    const header = compact ? 42 : 58;
    const rowHeight = compact ? 38 : ROW;
    const status = compact ? 22 : STATUS;
    const linkedHeader = compact ? 16 : 22;
    const linkedGap = compact ? 4 : 6;
    const note = compact ? 20 : 34;
    const footer = compact ? 46 : 62;
    const count = compact ? 19 : PAIRINGS;
    const fixed = header + count + LEGEND + rowHeight + status + (linked ? linkedHeader : 0) + note + footer;
    const rows = Math.ceil(linked / columns);
    const linkedHeight = compact && rows ? Math.min(31, Math.max(20, (room - fixed) / rows - linkedGap)) : SMALL_ROW;
    const h = Math.min(room, fixed + rows * (linkedHeight + linkedGap));
    const y = upright ? a.y + a.h - h - margin : a.y + (a.h - h) / 2;
    this.#panel.place(x, y, w, h);
    const inner = w - 2 * SPACE.lg;
    const cx = w / 2;
    const icon = compact ? 30 : 40;
    const iconY = (header - icon) / 2;
    this.#icon.place(cx - 9 - icon, iconY, icon, icon);
    this.#plus.place(cx - 9, iconY, 18, icon);
    this.#kindIcon.place(cx + 9, iconY, icon, icon);
    this.#complete.place(cx + 9 + icon + SPACE.sm, (header - 24) / 2, 24, 24);
    this.kit.layer.resizeCard(this.#pairings, inner, count);
    this.#pairings.place(SPACE.lg, header, inner, count);
    let top = header + count;
    this.kit.layer.resizeCard(this.#legend, inner, LEGEND);
    this.#legend.place(SPACE.lg, top, inner, LEGEND);
    top += LEGEND;
    const main = this.#run ? this.#rows.get(this.#run.smell.smell) : undefined;
    for (const row of this.#rows.values()) row.root.visible = false;
    if (main) {
      main.root.visible = true;
      main.root.opacity = 1;
      main.showValues(true);
      main.place(SPACE.lg, top, inner, rowHeight);
    }
    top += rowHeight;
    this.kit.layer.resizeCard(this.#status, inner, status);
    this.#status.place(SPACE.lg, top, inner, status);
    top += status;
    this.#also.visible = linked > 0;
    if (linked) {
      this.kit.layer.resizeCard(this.#also, inner, linkedHeader);
      this.#also.place(SPACE.lg + 4, top, inner, linkedHeader);
      top += linkedHeader;
      const indent = compact ? 0 : 18;
      const width = (inner - indent - (columns - 1) * linkedGap) / columns;
      for (const [i, smell] of this.#linked.entries()) {
        const row = this.#rows.get(smell)!;
        row.root.visible = true;
        row.root.opacity = 0.82;
        row.showValues(!compact);
        row.place(SPACE.lg + indent + (i % columns) * (width + linkedGap),
          top + Math.floor(i / columns) * (linkedHeight + linkedGap), width, linkedHeight);
      }
      top += rows * (linkedHeight + linkedGap);
    }
    this.kit.layer.resizeCard(this.#note, inner, note);
    this.#note.place(SPACE.lg, top, inner, note);
    // Again as wide as its words need, Done the rest, up to a pair of equal buttons.
    const again = Math.min(Button.widthFor(this.kit, { label: WORDS.again }), (inner - SPACE.md) / 2 + 30);
    const done = Math.min(Math.max(again, 150), inner - SPACE.md - again);
    const left = (w - again - SPACE.md - done) / 2;
    const buttonHeight = compact ? 36 : 40;
    const buttonY = h - (footer + buttonHeight) / 2;
    this.#again.place(left, buttonY, again, buttonHeight);
    this.#done.place(left + again + SPACE.md, buttonY, done, buttonHeight);
  }

  /** Until the reading is in, nothing puts the card away: Back, Done and Again wait for it. */
  override press(button: RemoteButton, repeat: boolean) {
    if (this.#shown !== "after" && (button === "back" || button === "select")) return;
    super.press(button, repeat);
  }

  override update(dt: number): boolean {
    if (this.shown) this.#sync();
    return super.update(dt);
  }

  /** What assistive technology reads: the lesson, and its smell's readings as the card shows them. */
  get accessName() {
    const run = this.#run;
    if (!run) return STRINGS.home.lessons;
    const name = STRINGS.flyBook.smells[run.smell.smell as keyof typeof STRINGS.flyBook.smells] ?? run.smell.smell;
    return run.kind === "sweet" ? STRINGS.lessons.sweet(name) : STRINGS.lessons.fright(name);
  }

  get accessBody() {
    const run = this.#run;
    if (!run) return undefined;
    const count = pairingSummary(run);
    if (this.#shown !== "after") return `${count}. ${WORDS.reading}.`;
    const line = (smell: string) => {
      const find = (all: readonly SmellMemoryReading[] | null | undefined) => all?.find((r) => r.smell === smell) ?? null;
      const before = find(run.before), after = find(run.after);
      const name = STRINGS.flyBook.smells[smell as keyof typeof STRINGS.flyBook.smells] ?? smell;
      return `${name}. ${STRINGS.flyBook.sweet} ${roundedSmellPercent(before?.sweet ?? null)} to ${roundedSmellPercent(after?.sweet ?? null)}. ${STRINGS.lessons.ball} ${roundedSmellPercent(before?.fright ?? null)} to ${roundedSmellPercent(after?.fright ?? null)}.`;
    };
    const status = changeWords(taughtChange(run));
    return [`${count}.`, line(run.smell.smell), status ? `${status}.` : "", ...this.#linked.map(line), STRINGS.memoryWiring].filter(Boolean).join(" ");
  }

  /** What tests read. */
  publish(d: DOMStringMap) {
    const run = this.#run;
    d.lessonResult = this.shown ? this.#shown : "";
    d.lessonLinked = this.#linked.join(",");
    d.lessonFocus = this.shown ? this.focusedId : "";
    if (run) {
      const fmt = (r: SmellMemoryReading | null) => (r ? `${(r.sweet ?? NaN).toFixed(4)}/${(r.fright ?? NaN).toFixed(4)}` : "");
      d.lessonBefore = fmt(run.reading("before"));
      d.lessonAfter = fmt(run.reading("after"));
    }
  }

  /** Follows the lesson: its smell, then its readings as the brain answers. */
  #sync() {
    const run = this.#host.lesson;
    if (run !== this.#run) {
      this.#run = run;
      this.#shown = "none";
      this.#statusText = WORDS.reading;
      this.#pairings.invalidate();
      this.#status.invalidate();
      this.#linked = [];
      if (run) {
        this.#icon.image = this.kit.icon(run.smell.icon);
        this.#kindIcon.image = this.kit.icon(run.kind === "sweet" ? "food-sugar" : "slot-ball");
        this.#complete.visible = false;
      }
      this.#again.enabled = this.#done.enabled = false;
      if (this.#frame) this.layout(this.#frame);
    }
    if (!run) return;
    const row = this.#rows.get(run.smell.smell)!;
    if (this.#shown === "none" && run.before !== undefined) {
      this.#shown = "before";
      row.set(run.reading("before"), false);
    }
    if (this.#shown !== "after" && run.after !== undefined && run.before !== undefined) {
      this.#shown = "after";
      row.compare(run.reading("before"), run.reading("after"));
      this.#linked = movedWith(run.smell.smell, run.before, run.after);
      for (const smell of this.#linked) {
        const find = (all: readonly SmellMemoryReading[] | null | undefined) => all?.find((r) => r.smell === smell) ?? null;
        this.#rows.get(smell)!.compare(find(run.before), find(run.after));
      }
      this.#complete.visible = run.objective.ended === "done";
      this.#again.enabled = this.#done.enabled = true;
      const change = taughtChange(run);
      const status = changeWords(change);
      this.#statusText = status ?? "";
      this.#status.invalidate();
      if (this.#frame) this.layout(this.#frame);
      // A reading that went up, by enough to see, earns a sparkle; one that went back down is shown as plainly as any other number.
      if (run.objective.ended === "done" && change !== null && change >= TINY) {
        const r = row.root;
        this.#sparkle.burst(r.x + r.w * 0.7, r.y + r.h / 2, 40);
      }
    }
  }
}
