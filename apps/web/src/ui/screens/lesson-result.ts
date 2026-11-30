// A lesson's end (docs/design.md, "Lessons"): the smell's memory card rises,
// first as it was when the lesson began, then filling from the brain's own
// synapses as they are now, before and after side by side. The one line of
// explanation is the fly book's: "Smell-linked wiring changes." Smells that
// share Kenyon cells with it move too, and those that did are shown under it,
// smaller. A change too small to see says so, with its numbers, and none
// says there was none. Nothing here says what the fly will do next. Until
// the brain has answered, the card can't be put away: what it is waiting
// for is the point of the lesson.

import { Button, LabelPill, Panel, SPACE, Sparkle, TYPE, slideIn, write } from "@fly/ui";
import type { Card, Kit, Sprite } from "@fly/ui";
import type { RemoteButton } from "@fly/contracts";
import type { Frame } from "../../display.ts";
import { LESSON_SMELLS } from "../../lessons/catalog.ts";
import type { LessonRun } from "../../lessons/run.ts";
import type { SmellMemoryReading } from "../../smell-memory.ts";
import { KitScreen } from "../shell/screen.ts";
import { safeRect } from "../layout.ts";
import { SmellRow, smellPercent, smellRowGauges } from "../smell-row.ts";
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

/** How much the taught group's reading moved, in its own units (0 to 1), or null without both readings. */
export function taughtChange(run: Pick<LessonRun, "kind" | "reading">): number | null {
  const before = run.reading("before"), after = run.reading("after");
  const key = run.kind === "sweet" ? "sweet" : "fright";
  const a = before?.[key], b = after?.[key];
  return a == null || b == null ? null : b - a;
}

/** What the card says of the taught reading's change: none, a tiny one with its size in points, or nothing (the numbers say it). */
export function changeWords(change: number | null): string | null {
  if (change === null) return null;
  if (change === 0) return WORDS.none;
  if (Math.abs(change) >= TINY) return null;
  const points = change * 100;
  return `${WORDS.tiny}, ${points > 0 ? "+" : "−"}${Math.abs(points).toFixed(2)}%`;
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
  const w = Math.max(1, Math.min(upright ? a.w - 2 * margin : 440, a.w - 2 * margin));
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
  readonly #rows: Map<string, SmellRow> = new Map();
  readonly #also: Card;
  readonly #note: Card;
  readonly #status: LabelPill;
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
    this.#note = layer.card("lesson:note", 1, 1, (g, w, h) => write(g, STRINGS.flyBook.memoryExplanation, w / 2, h / 2, { size: TYPE.caption, ink: "soft", align: "center", width: w }), pane);
    this.#also.hittable = this.#note.hittable = false;
    this.#status = new LabelPill(kit, this.id, "status", pane, WORDS.reading);
    this.#again = new Button(this.surface, "lesson-again", { label: WORDS.again }, pane);
    this.#again.onActivate = () => host.again();
    this.#done = new Button(this.surface, "lesson-done", { label: WORDS.done, primary: true }, pane);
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
    const h = Math.min(a.h - 2 * margin, 58 + LEGEND + ROW + STATUS + (this.#linked.length ? 22 + this.#linked.length * (SMALL_ROW + 6) : 0) + 34 + 62);
    const y = upright ? a.y + a.h - h - margin : a.y + (a.h - h) / 2;
    this.#panel.place(x, y, w, h);
    const inner = w - 2 * SPACE.lg;
    const cx = w / 2;
    this.#icon.place(cx - 9 - 40, 10, 40, 40);
    this.#plus.place(cx - 9, 10, 18, 40);
    this.#kindIcon.place(cx + 9, 10, 40, 40);
    this.#complete.place(cx + 9 + 40 + SPACE.sm, 18, 24, 24);
    let top = 58;
    this.kit.layer.resizeCard(this.#legend, inner, LEGEND);
    this.#legend.place(SPACE.lg, top, inner, LEGEND);
    top += LEGEND;
    const main = this.#run ? this.#rows.get(this.#run.smell.smell) : undefined;
    for (const row of this.#rows.values()) row.root.visible = false;
    if (main) {
      main.root.visible = true;
      main.root.opacity = 1;
      main.place(SPACE.lg, top, inner, ROW);
    }
    top += ROW;
    this.#status.placeAt(w / 2, top + 4);
    top += STATUS;
    this.#also.visible = this.#linked.length > 0;
    if (this.#linked.length) {
      this.kit.layer.resizeCard(this.#also, inner, 18);
      this.#also.place(SPACE.lg + 4, top, inner, 18);
      top += 22;
      for (const smell of this.#linked) {
        const row = this.#rows.get(smell)!;
        row.root.visible = true;
        // The neighbours are shown gently: smaller, a little faded.
        row.root.opacity = 0.82;
        row.place(SPACE.lg + 18, top, inner - 18, SMALL_ROW);
        top += SMALL_ROW + 6;
      }
    }
    this.kit.layer.resizeCard(this.#note, inner, 24);
    this.#note.place(SPACE.lg, top, inner, 24);
    // Again as wide as its words need, Done the rest, up to a pair of equal buttons.
    const again = Math.min(Button.widthFor(this.kit, { label: WORDS.again }), (inner - SPACE.md) / 2 + 30);
    const done = Math.min(Math.max(again, 150), inner - SPACE.md - again);
    const left = (w - again - SPACE.md - done) / 2;
    this.#again.place(left, h - 52, again, 40);
    this.#done.place(left + again + SPACE.md, h - 52, done, 40);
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
    const timedOut = run.objective.ended === "time";
    if (this.#shown !== "after") return timedOut ? `${WORDS.timeUp}. ${WORDS.reading}.` : WORDS.reading;
    const line = (smell: string) => {
      const find = (all: readonly SmellMemoryReading[] | null | undefined) => all?.find((r) => r.smell === smell) ?? null;
      const before = find(run.before), after = find(run.after);
      const name = STRINGS.flyBook.smells[smell as keyof typeof STRINGS.flyBook.smells] ?? smell;
      return `${name}. ${STRINGS.flyBook.sweet} ${smellPercent(before?.sweet ?? null)} to ${smellPercent(after?.sweet ?? null)}. ${STRINGS.lessons.ball} ${smellPercent(before?.fright ?? null)} to ${smellPercent(after?.fright ?? null)}.`;
    };
    const status = timedOut ? WORDS.timeUp : changeWords(taughtChange(run));
    return [line(run.smell.smell), status ? `${status}.` : "", ...this.#linked.map(line), STRINGS.flyBook.memoryExplanation].filter(Boolean).join(" ");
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
      row.set(run.reading("before"), true);
      this.#status.text = run.objective.ended === "time" ? WORDS.timeUp : WORDS.reading;
      this.#status.show(true);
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
      const status = run.objective.ended === "time" ? WORDS.timeUp : changeWords(change);
      this.#status.text = status ?? "";
      this.#status.show(status !== null);
      if (this.#frame) this.layout(this.#frame);
      // A reading that went up, by enough to see, earns a sparkle; one that went back down is shown as plainly as any other number.
      if (change !== null && change >= TINY) {
        const r = row.root;
        this.#sparkle.burst(r.x + r.w * 0.7, r.y + r.h / 2, 40);
      }
    }
  }
}
