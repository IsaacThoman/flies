import { Button, Glass, IconBubble, LabelPill, Panel, Scrim, SIZE, TYPE, paragraph, slideIn, write } from "@fly/ui";
import type { Card, Kit, KitPoint } from "@fly/ui";
import type { Frame } from "../../display.ts";
import { LESSON_KINDS, LESSON_SMELLS, LESSONS_UNLOCK } from "../../lessons/catalog.ts";
import type { LessonKind } from "../../lessons/catalog.ts";
import type { Notebook } from "../../notebook/notebook.ts";
import type { SmellMemoryReading } from "../../smell-memory.ts";
import { KitScreen } from "../shell/screen.ts";
import { SmellRow, smellPercent, smellRowColumns } from "../smell-row.ts";
import { drawSealCount, sealCountWidth, sealDescription, sealMomentIcon, waxSeal } from "../seals.ts";
import { STRINGS } from "../strings.ts";
import { lessonsLayout, lessonsState } from "./lessons-model.ts";
import type { LessonReadiness } from "./lessons-model.ts";
import { momentLabel } from "./notebook-model.ts";
import type { Point, Shell } from "./types.ts";

export interface LessonsHost {
  readonly notebook: Pick<Notebook, "state" | "isUnlocked" | "revision">;
  smellMemory(): readonly SmellMemoryReading[] | null;
  metSmells(): readonly string[];
  /** Lessons use the followed fly's live brain at its own place. */
  lessonReady(): LessonReadiness;
  startLesson(smell: string, kind: LessonKind): void;
  showToday(): void;
}

const WORDS = STRINGS.lessons;
const MEMORY = STRINGS.flyBook;
const ACTIONS = {
  sweet: { icon: "food-sugar", tint: [1, 0.88, 0.71] },
  fright: { icon: "slot-ball", tint: [0.83, 0.80, 0.99] },
} as const;
const LEAVE: KitPoint = { type: "leave", x: 0, y: 0, dx: 0, dy: 0, tap: false, hit: null };

export class LessonsScreen extends KitScreen {
  readonly id = "lessons" as const;
  readonly #scrim: Scrim;
  readonly #panel: Panel;
  readonly #back: IconBubble;
  readonly #heading: Card;
  readonly #status: LabelPill;
  readonly #lockGlass = new Glass();
  readonly #lockFace: Card;
  readonly #today: Button;
  readonly #legends: readonly (readonly [Card, Card])[];
  readonly #note: Card;
  readonly #caption: LabelPill;
  #captionX = 0;
  #captionY = 0;
  readonly #values: Button;
  #showValues = false;
  readonly #host: LessonsHost;
  readonly #rows: { row: SmellRow; buttons: IconBubble[] }[];
  #state: ReturnType<typeof lessonsState>;
  #notebook: LessonsHost["notebook"] | null = null;
  #revision = -1;
  #met: readonly string[] | null = null;
  #readings: readonly SmellMemoryReading[] | null = null;
  #percentList = "";

  constructor(shell: Shell, kit: Kit, host: LessonsHost) {
    super(shell, kit, "lessons");
    this.#host = host;
    this.#state = lessonsState(host.notebook.state, host.lessonReady());
    const { surface } = this;
    const { layer } = kit;
    this.#scrim = layer.add(new Scrim(0.035, 0.12, 0.20, 0.23), surface.content);
    this.#panel = new Panel(surface, "panel", { radius: 28 });
    this.#panel.glass.solid = true;
    const parent = this.#panel.root;
    this.#back = new IconBubble(surface, "back", { icon: "back" }, parent);
    this.#back.onActivate = () => shell.back();
    this.#heading = this.#text("title", STRINGS.home.lessons, TYPE.heading);
    this.#status = new LabelPill(kit, this.id, "status", parent);
    this.#lockGlass.radius = 12;
    this.#lockGlass.shadow = 0.25;
    layer.add(this.#lockGlass, parent);
    this.#lockFace = layer.card("lessons:locked", 1, 1, (g, w, h) => {
      const seal = this.#state.seal;
      if (!seal) return;
      const y = h / 2;
      const routeWidth = sealCountWidth(g, seal);
      const text = seal.moment ? momentLabel(seal.moment) : STRINGS.seals.locked;
      waxSeal(g, sealMomentIcon(seal), 22, y, 29);
      paragraph(g, text, 45, y, Math.max(1, w - routeWidth - 67), { size: TYPE.min, lines: 2, leading: 1.12 });
      const divider = w - routeWidth - 17;
      g.fillStyle = "rgba(64, 97, 105, 0.22)";
      g.fillRect(divider, y - 10, 1, 20);
      drawSealCount(g, seal, w - routeWidth / 2 - 10, y);
    }, parent);
    this.#lockFace.hittable = false;
    this.#today = new Button(surface, "today", { label: STRINGS.homeDaily.today, primary: true, labelSize: TYPE.label }, parent);
    this.#today.onActivate = () => host.showToday();
    this.#legends = [0, 1].map((i) => [
      this.#text(`sugar-heading-${i}`, MEMORY.sweet, TYPE.min, true),
      this.#text(`fright-heading-${i}`, WORDS.ball, TYPE.min, true),
    ]);
    this.#note = this.#text("note", STRINGS.memoryWiringShort, TYPE.min, true);
    this.#rows = LESSON_SMELLS.map((scent) => ({
      row: new SmellRow(surface, `scent-${scent.smell}`, scent, parent, WORDS.ball),
      buttons: LESSON_KINDS.map((kind) => {
        const name = MEMORY.smells[scent.smell as keyof typeof MEMORY.smells] ?? scent.smell;
        const button = new IconBubble(surface, `${scent.smell}:${kind}`, { ...ACTIONS[kind], jelly: true }, parent);
        button.semantic = { group: name, name: WORDS[kind](name) };
        button.onActivate = () => {
          if (host.notebook.isUnlocked(LESSONS_UNLOCK) && host.lessonReady() === "ready") host.startLesson(scent.smell, kind);
        };
        return button;
      }),
    }));
    for (const { row } of this.#rows) row.showValues(false);
    this.#values = new Button(surface, "lesson-values", { label: WORDS.showValues, labelSize: TYPE.min }, parent);
    this.#values.semantic = { name: WORDS.showValues, expanded: false };
    this.#values.onActivate = () => {
      this.#showValues = !this.#showValues;
      this.#values.label = this.#showValues ? WORDS.hideValues : WORDS.showValues;
      this.#values.semantic!.name = this.#values.label;
      this.#values.semantic!.expanded = this.#showValues;
      for (const { row } of this.#rows) row.showValues(this.#showValues);
    };
    this.#caption = new LabelPill(kit, this.id, "action-caption", parent);
    this.#syncState();
  }

  override get pane() {
    this.#refresh();
    return super.pane;
  }

  override enter() {
    this.#refresh();
    this.#focusFirst();
    slideIn(this.#panel.root, 0, 18);
  }

  override hide() {
    this.surface.point(LEAVE);
    super.hide();
  }

  override point(point: Point) {
    if (point.type === "hover") this.surface.showFocus(false);
    if (point.type === "down" && point.hit?.id) {
      const widget = this.surface.widgets.get(point.hit.id);
      if (widget?.focusable) this.surface.focusOn(widget);
    }
    super.point(point);
    if (point.type === "up" && this.shell.shape.coarse) this.surface.point(LEAVE);
  }

  override update(dt: number) {
    if (!this.surface.root.visible) return false;
    if (this.shown) {
      this.#refresh();
      this.#syncCaption();
    }
    return super.update(dt);
  }

  layout(frame: Frame) {
    const locked = !!this.#state.seal;
    const { x, y, w, h, side, portrait, narrow, short, columns, rows, row, gap, header, banner, legend, caption, footer } = lessonsLayout(frame, locked);
    const inset = narrow ? 4 : portrait || short ? 10 : 20;
    const body = w - 2 * inset;
    const target = portrait || short ? SIZE.target : 42;
    const actionGap = narrow || short ? 4 : portrait ? 6 : 10;
    const columnGap = 12;
    const columnWidth = (body - (columns - 1) * columnGap) / columns;
    const rowWidth = Math.max(1, columnWidth - (locked ? 0 : 2 * (target + actionGap) + 2));
    this.#scrim.place(0, 0, frame.design.width, frame.design.height);
    this.#scrim.opacity = side ? 0.14 : 0.23;
    this.#panel.place(x, y, w, h);
    this.#back.place(inset, (header - target) / 2, target, target);
    this.#placeText(this.#heading, inset + target + 10, 0, Math.max(1, body - target - 10), header);
    if (!locked && this.#state.ready !== "ready") this.#status.placeAt(w - inset - this.#status.width / 2, (header - SIZE.labelPill) / 2);

    this.#caption.root.visible = !locked;
    if (locked) {
      this.#lockGlass.place(inset, header, body, banner - 4);
      this.#placeText(this.#lockFace, inset, header, body, banner - 4);
      const todayWidth = Math.min(body, 220);
      this.#today.place((w - todayWidth) / 2, h - footer + 6, todayWidth, 42);
      return;
    }
    const { name, gauge } = smellRowColumns(rowWidth);
    for (const [i, [sugar, fright]] of this.#legends.entries()) {
      sugar.visible = fright.visible = i < columns && gauge >= 39;
      const left = inset + i * (columnWidth + columnGap) + name;
      if (sugar.visible) {
        this.#placeText(sugar, left, header + banner, gauge, legend);
        this.#placeText(fright, left + gauge, header + banner, gauge, legend);
      }
    }
    for (const [i, { row: item, buttons }] of this.#rows.entries()) {
      const top = header + banner + legend + (i % rows) * (row + gap);
      const left = inset + Math.floor(i / rows) * (columnWidth + columnGap);
      item.place(left, top, rowWidth, row);
      const diameter = Math.min(target, row);
      const actionX = left + columnWidth - 2 * target - actionGap;
      for (let i = 0; i < buttons.length; i++) {
        buttons[i].place(actionX + i * (target + actionGap), top + (row - diameter) / 2, target, diameter);
      }
    }
    this.#captionX = w / 2;
    this.#captionY = h - footer - caption + (caption < SIZE.labelPill ? 0 : 2);
    this.#caption.height = Math.min(SIZE.labelPill, caption);
    this.#caption.size = short ? TYPE.min : TYPE.label;
    this.#caption.placeAt(this.#captionX, this.#captionY);
    const valuesW = 96;
    this.#note.visible = portrait ? body >= 160 : body - valuesW - 6 >= 160;
    if (portrait) {
      this.#placeText(this.#note, inset, h - footer, body, 20);
      this.#values.place((w - valuesW) / 2, h - footer + 21, valuesW, SIZE.target);
    } else {
      this.#placeText(this.#note, inset, h - footer, body - valuesW - 6, footer);
      this.#values.place(w - inset - valuesW, h - footer + 2, valuesW, SIZE.target);
    }
  }

  publish(data: DOMStringMap) {
    data.lessonsLocked = this.#state.seal ? String(this.#state.seal.count) : "";
    data.lessonsReady = this.#state.ready;
    data.lessonsFocus = this.focusedId;
    data.lessonsReadings = this.#percentList;
  }

  /** What assistive technology reads: why the lessons can't start and what the gauges measure. */
  get accessBody() {
    if (this.#state.seal) return sealDescription(this.#state.seal);
    const status = this.#state.ready === "brain" ? `${WORDS.waking}.` : this.#state.ready === "table" ? `${WORDS.atHome}.` : "";
    return [status, STRINGS.memoryWiring].filter(Boolean).join(" ");
  }

  #refresh() {
    const { notebook } = this.#host;
    const ready = this.#host.lessonReady();
    const changed = this.#notebook !== notebook || notebook.revision !== this.#revision;
    const readinessChanged = ready !== this.#state.ready;
    if (changed || readinessChanged) {
      const wasLocked = !!this.#state.seal;
      this.#state = lessonsState(notebook.state, ready);
      const seal = this.#state.seal;
      if (seal) this.#lockFace.invalidate();
      if (wasLocked !== !!seal || readinessChanged) {
        this.#syncState();
        this.layout(this.shell.shape);
        if (!this.surface.focus.current?.focusable) this.#focusFirst();
      }
    }

    const readings = this.#host.smellMemory();
    const met = this.#host.metSmells();
    if (!changed && readings === this.#readings && met === this.#met) {
      if (readinessChanged && this.shown) this.shell.menuChanged?.();
      return;
    }
    this.#notebook = notebook;
    this.#revision = notebook.revision;
    this.#readings = readings;
    this.#met = met;
    const summary: string[] = [];
    for (const [i, { smell }] of LESSON_SMELLS.entries()) {
      const reading = readings?.find((item) => item.smell === smell) ?? null;
      this.#rows[i].row.set(reading, met.includes(smell));
      summary.push(`${smell}:${smellPercent(reading?.sweet ?? null)}/${smellPercent(reading?.fright ?? null)}`);
    }
    this.#percentList = summary.join(",");
    if (this.shown) this.shell.menuChanged?.();
  }

  #syncState() {
    const { seal, ready, canStart } = this.#state;
    const locked = !!seal;
    this.#lockGlass.visible = this.#lockFace.visible = locked;
    if (ready !== "ready") this.#status.text = ready === "brain" ? WORDS.waking : WORDS.atHome;
    this.#status.show(!locked && ready !== "ready");
    this.#today.root.visible = !!locked;
    this.#values.root.visible = !locked;
    this.#note.visible = !locked;
    for (const pair of this.#legends) for (const title of pair) title.visible = !locked;
    for (const { row, buttons } of this.#rows) {
      row.root.visible = !locked;
      for (const button of buttons) {
        button.root.visible = !locked;
        button.enabled = canStart;
      }
    }
  }

  #syncCaption() {
    for (const { buttons } of this.#rows) {
      for (const button of buttons) {
        if (!this.#state.canStart || (!button.focused && !button.hovered)) continue;
        const name = button.semantic!.name!;
        if (name !== this.#caption.text) {
          this.#caption.text = name;
          this.#caption.placeAt(this.#captionX, this.#captionY);
        }
        this.#caption.show(true);
        return;
      }
    }
    this.#caption.show(false);
  }

  #focusFirst() {
    this.surface.focusOn(this.#state.seal ? this.#today : this.#state.canStart ? this.#rows[0].buttons[0] : this.#back);
  }

  #text(id: string, text: string, size: number, centered = false) {
    const card = this.kit.layer.card(`lessons:${id}`, 1, 1, (g, w, h) => write(g, text, centered ? w / 2 : 0, h / 2, {
      align: centered ? "center" : "left", size, width: w, ink: centered ? "soft" : "ink",
    }), this.#panel.root);
    card.hittable = false;
    return card;
  }

  #placeText(card: Card, x: number, y: number, w: number, h: number) {
    this.kit.layer.resizeCard(card, w, h);
    card.place(x, y, w, h);
  }
}
