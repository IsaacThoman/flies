import { Button, Glass, Group, KIT_HIT, RADIUS, Scrim, StampEmblem, Surface, TYPE, Target, Widget, slideIn, write } from "@fly/ui";
import type { Card, Kit, KitPoint } from "@fly/ui";
import type { RemoteButton } from "@fly/contracts";
import type { Frame } from "../../display.ts";
import type { NotebookDocument } from "../../notebook/notebook.ts";
import { safeRect } from "../layout.ts";
import { STRINGS } from "../strings.ts";
import { notebookLayout } from "./notebook-model.ts";
import { notebookWeek } from "./notebook-week-model.ts";
import type { NotebookWeek } from "./notebook-week-model.ts";

const WORDS = STRINGS.notebook;

function earnedDays(week: NotebookWeek) {
  return week.dates.filter(({ earned }) => earned).map(({ fullDate }) => fullDate).join(", ");
}

export class WeekStrip extends Widget {
  readonly #face: Card;
  readonly #hit: Target | null;
  readonly #stamps: StampEmblem[];
  readonly #full: boolean;
  #week: NotebookWeek | undefined;

  constructor(surface: Surface, id: string, parent: Group, full = false) {
    super(surface, id, parent, !full);
    this.#full = full;
    this.#face = this.card("days", 1, 1, (g, w, h) => this.#paint(g, w, h));
    this.#face.hittable = false;
    this.#hit = full ? null : this.layer.add(new Target(), this.root).is(KIT_HIT, 0, 0, id);
    if (this.#hit) this.#hit.owner = surface.owner;
    this.#stamps = Array.from({ length: 7 }, (_, i) => {
      const stamp = new StampEmblem(surface, `${id}:${i}`, { icon: "stamp-today", earned: true, focusable: false }, this.root);
      stamp.semanticVisible = () => false;
      stamp.root.visible = false;
      return stamp;
    });
    this.semanticVisible = () => !full;
    this.ringRadius = RADIUS.control;
  }

  show(week: NotebookWeek) {
    const old = this.#week;
    if (old?.title === week.title && old.dates.every((day, i) =>
      day.date === week.dates[i].date && day.earned === week.dates[i].earned && day.today === week.dates[i].today)) return;
    this.#week = week;
    this.semantic = { name: WORDS.week, value: week.title, description: earnedDays(week) };
    for (let i = 0; i < this.#stamps.length; i++) this.#stamps[i].root.visible = week.dates[i].earned;
    this.#face.invalidate();
  }

  #diameter(w: number, h: number) {
    return Math.max(1, Math.min(w / 7 - 5, h - (this.#full ? 34 : 23), this.#full ? 58 : 33));
  }

  protected layout(w: number, h: number) {
    this.resize(this.#face, w, h);
    this.#face.place(0, 0, w, h);
    this.#hit?.place(0, 0, w, h);
    const d = this.#diameter(w, h) - 4;
    for (let i = 0; i < this.#stamps.length; i++) {
      this.#stamps[i].place(w * (i + 0.5) / 7 - d / 2, 6, Math.max(1, d), Math.max(1, d));
    }
  }

  #paint(g: CanvasRenderingContext2D, w: number, h: number) {
    if (!this.#week) return;
    if (!this.#full) {
      g.beginPath();
      g.roundRect(0.5, 0.5, w - 1, h - 1, RADIUS.control);
      g.fillStyle = "#f4eee1";
      g.fill();
      g.strokeStyle = "#e4d9c5";
      g.stroke();
    }
    const d = this.#diameter(w, h);
    for (let i = 0; i < this.#week.dates.length; i++) {
      const day = this.#week.dates[i];
      const x = w * (i + 0.5) / 7;
      g.beginPath();
      g.arc(x, 4 + d / 2, d / 2, 0, 2 * Math.PI);
      g.fillStyle = "#fffaf0";
      g.fill();
      g.strokeStyle = day.today ? "#269992" : "#d7c8ae";
      g.lineWidth = day.today ? 2 : 1;
      g.stroke();
      const style = { size: TYPE.min, align: "center" as const, width: w / 7, ink: "soft" as const };
      write(g, day.initial, x, d + 13, style);
      if (this.#full) write(g, String(day.number), x, d + 30, style);
    }
  }
}

export class WeekPage {
  readonly surface: Surface;
  readonly #scrim: Scrim;
  readonly #sheet: Group;
  readonly #backing: Glass;
  readonly #paper: Card;
  readonly #days: WeekStrip;
  readonly #previous: Button;
  readonly #next: Button;
  readonly #close: Button;
  #doc: NotebookDocument | null = null;
  #week: NotebookWeek | null = null;

  constructor(kit: Kit, close: () => void) {
    this.surface = new Surface(kit, "notebook");
    this.surface.semanticModal = true;
    this.surface.root.visible = false;
    const { layer } = kit;
    this.#scrim = layer.add(new Scrim(0.04, 0.12, 0.19, 0.36), this.surface.content);
    this.#sheet = layer.add(new Group(), this.surface.content);
    this.#backing = layer.add(new Glass(), this.#sheet);
    this.#backing.radius = RADIUS.panel;
    this.#backing.shadow = 0.58;
    this.#paper = layer.card("notebook:week-page", 1, 1, (g, w, h) => {
      const wash = g.createLinearGradient(0, 0, 0, h);
      wash.addColorStop(0, "#fffefa");
      wash.addColorStop(1, "#f7edda");
      g.fillStyle = wash;
      g.beginPath();
      g.roundRect(0, 0, w, h, RADIUS.panel - 2);
      g.fill();
      g.strokeStyle = "#dfceb0";
      g.beginPath();
      g.moveTo(16, 47.5);
      g.lineTo(w - 16, 47.5);
      g.stroke();
      write(g, this.#week?.title ?? "", w / 2, 26, { size: TYPE.emphasis, align: "center", width: w - 36 });
    }, this.#sheet);
    this.#paper.hittable = false;
    this.#days = new WeekStrip(this.surface, "week:days", this.#sheet, true);
    this.#previous = new Button(this.surface, "week:previous", { icon: "chevron-left" }, this.#sheet);
    this.#next = new Button(this.surface, "week:next", { icon: "chevron-right" }, this.#sheet);
    this.#close = new Button(this.surface, "week:close", { icon: "close" }, this.#sheet);
    this.#previous.semantic = { name: WORDS.previousWeek };
    this.#next.semantic = { name: WORDS.nextWeek };
    this.#close.semantic = { name: "Back" };
    this.#previous.onActivate = () => this.#turn(-1);
    this.#next.onActivate = () => this.#turn(1);
    this.#close.onActivate = close;
  }

  get open() { return this.surface.root.visible; }
  get pane() { return this.open ? this.#sheet : null; }
  get date() { return this.#week?.dates[0].date ?? ""; }

  get accessBody() {
    const week = this.#week;
    return week ? [week.title, earnedDays(week), WORDS.dailyRule].filter(Boolean).join(". ") : "";
  }

  show(doc: NotebookDocument, focus: boolean) {
    this.#doc = doc;
    this.#setWeek(notebookWeek(doc));
    this.surface.root.visible = true;
    this.surface.kit.layer.raise(this.surface.root);
    this.surface.focusOn(this.#close);
    this.surface.showFocus(focus);
    slideIn(this.#sheet, 0, 24);
  }

  refresh(doc: NotebookDocument) {
    this.#doc = doc;
    this.#setWeek(notebookWeek(doc, this.#week?.offset));
  }

  hide() {
    this.surface.root.visible = false;
    this.#doc = null;
    this.#week = null;
  }

  press(button: RemoteButton, repeat: boolean) {
    if (button === "left" || button === "right") {
      this.surface.showFocus(true);
      if (!repeat) this.#turn(button === "left" ? -1 : 1);
    } else if (this.surface.press(button, repeat) === "back") {
      this.#close.onActivate?.(0);
    }
  }

  point(point: KitPoint) {
    this.surface.point(point);
  }

  layout(frame: Frame) {
    const safe = safeRect(frame);
    const book = notebookLayout(frame);
    const w = Math.max(1, Math.min(480, book.w, safe.w - 24));
    const h = Math.max(1, Math.min(220, safe.h - 20));
    this.#scrim.place(0, 0, frame.design.width, frame.design.height);
    const x = book.side ? book.x + book.w - w : safe.x + (safe.w - w) / 2;
    this.#sheet.place(x, safe.y + (safe.h - h) * (book.side ? 0.5 : 0.78), w, h);
    this.#backing.place(0, 0, w, h);
    this.surface.kit.layer.resizeCard(this.#paper, w - 4, h - 4);
    this.#paper.place(2, 2, w - 4, h - 4);
    this.#days.place(12, 59, w - 24, h - 122);
    const y = h - 53;
    this.#previous.place(14, y, 42, 39);
    this.#next.place(w - 56, y, 42, 39);
    this.#close.place((w - 42) / 2, y, 42, 39);
  }

  #turn(by: number) {
    if (!this.#doc || !this.#week) return;
    const week = notebookWeek(this.#doc, this.#week.offset + by);
    if (week.offset !== this.#week.offset) this.#setWeek(week);
  }

  #setWeek(week: NotebookWeek) {
    const date = this.date;
    this.#week = week;
    this.#days.show(week);
    this.#previous.enabled = week.previous;
    this.#next.enabled = week.next;
    if (this.date !== date) this.#paper.invalidate();
  }
}
