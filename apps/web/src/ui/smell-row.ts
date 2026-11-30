import { COLOR, Gauge, Glass, TYPE, Widget, write } from "@fly/ui";
import type { Card, Quad, Sprite, Surface } from "@fly/ui";
import type { LessonSmell } from "../lessons/catalog.ts";
import type { SmellMemoryReading } from "../smell-memory.ts";
import { STRINGS } from "./strings.ts";

const WORDS = STRINGS.flyBook;
const INSET = 8;

const spokenReading = (text: string) => text
  .replaceAll(WORDS.unavailable, "unavailable")
  .replaceAll("→", "to")
  .replaceAll("<", "under ");

export function smellPercent(value: number | null) {
  if (value === null) return WORDS.unavailable;
  const percent = value * 100;
  // Small readings keep their hundredths, so a small change still shows as one.
  return `${percent === 0 ? "0" : percent < 1 ? percent.toFixed(2) : percent < 10 ? percent.toFixed(1) : percent.toFixed(0)}%`;
}

export function roundedSmellPercent(value: number | null) {
  if (value === null) return WORDS.unavailable;
  if (value > 0 && value < 0.01) return "<1%";
  return `${Math.round(value * 100)}%`;
}

export function smellRowColumns(width: number) {
  const small = width < 180;
  const name = Math.min(144, Math.max(small ? 76 : 87, width * 0.33));
  return { name, gauge: Math.max(1, (width - name - (small ? 4 : INSET)) / 2) };
}

/** Where a row's gauges go: beside its name, or, comparing in a narrow row, under it across the whole row. */
export function smellRowGauges(w: number, h: number, comparing: boolean) {
  const columns = smellRowColumns(w);
  const stacked = comparing && columns.gauge < 97 && h >= 38;
  return { stacked, name: stacked ? INSET : columns.name, gauge: stacked ? (w - 2 * INSET) / 2 : columns.gauge };
}

export class SmellRow extends Widget {
  readonly #glass = new Glass();
  readonly #icon: Sprite;
  readonly #badge = new Glass();
  readonly #check: Sprite;
  readonly #title: Card;
  readonly #sweet: Gauge;
  readonly #fright: Gauge;
  readonly #sweetLabel: Card;
  readonly #frightLabel: Card;
  #sweetText: string = WORDS.unavailable;
  #frightText: string = WORDS.unavailable;
  #comparing = false;
  #showValues = true;

  constructor(surface: Surface, id: string, { smell, icon }: Pick<LessonSmell, "smell" | "icon">, parent?: Quad, frightName: string = WORDS.fright) {
    super(surface, id, parent, false);
    this.#glass.radius = 12;
    this.#glass.shadow = 0.35;
    this.layer.add(this.#glass, this.root);
    this.#icon = this.layer.sprite(this.kit.icon(icon), this.root);
    this.layer.add(this.#badge, this.root);
    this.#badge.radius = 7;
    this.#badge.shadow = 0;
    // Only a smell the fly has met is marked: a mark for one it hasn't would read as something to tick.
    this.#badge.visible = false;
    this.#check = this.layer.sprite(this.kit.icon("check"), this.root);
    this.#check.visible = false;
    const title = WORDS.smells[smell as keyof typeof WORDS.smells] ?? smell;
    this.#title = this.card("name", 1, 1, (g, w, h) => write(g, title, 0, h / 2, { size: w < 68 ? TYPE.min : TYPE.label, width: w }));
    this.#sweet = new Gauge(surface, `${id}:sugar`, { color: COLOR.hunger, value: 0 }, this.root);
    this.#fright = new Gauge(surface, `${id}:fright`, { color: COLOR.sleep, value: 0 }, this.root);
    // Read out as the row shows them: the smell's two readings, in its words ("0% → 31%"), grouped under its name.
    this.#sweet.semantic = { name: `${title}, ${WORDS.sweet}`, group: title, valueText: spokenReading(WORDS.unavailable) };
    this.#fright.semantic = { name: `${title}, ${frightName}`, group: title, valueText: spokenReading(WORDS.unavailable) };
    this.#sweetLabel = this.card("sugar-label", 1, 1, (g, w, h) => this.#writeValue(g, w, h, this.#sweetText));
    this.#frightLabel = this.card("fright-label", 1, 1, (g, w, h) => this.#writeValue(g, w, h, this.#frightText));
    this.#title.hittable = this.#sweetLabel.hittable = this.#frightLabel.hittable = false;
  }

  set(reading: SmellMemoryReading | null, met: boolean) {
    this.#check.visible = this.#badge.visible = met;
    this.#sweet.marker = this.#fright.marker = null;
    this.#show(reading, smellPercent(reading?.sweet ?? null), smellPercent(reading?.fright ?? null));
    this.#compareLayout(false);
  }

  compare(before: SmellMemoryReading | null, after: SmellMemoryReading | null) {
    this.#sweet.marker = before?.sweet ?? null;
    this.#fright.marker = before?.fright ?? null;
    this.#show(after,
      `${roundedSmellPercent(before?.sweet ?? null)} → ${roundedSmellPercent(after?.sweet ?? null)}`,
      `${roundedSmellPercent(before?.fright ?? null)} → ${roundedSmellPercent(after?.fright ?? null)}`);
    this.#compareLayout(true);
  }

  showValues(visible: boolean) {
    if (visible === this.#showValues) return;
    this.#showValues = visible;
    if (this.root.w > 0) this.layout(this.root.w, this.root.h);
  }

  #show(reading: SmellMemoryReading | null, sweet: string, fright: string) {
    this.#sweet.value = reading?.sweet ?? 0;
    this.#fright.value = reading?.fright ?? 0;
    if (sweet !== this.#sweetText) {
      this.#sweetText = sweet;
      this.#sweetLabel.invalidate();
      this.#sweet.semantic!.valueText = spokenReading(sweet);
    }
    if (fright !== this.#frightText) {
      this.#frightText = fright;
      this.#frightLabel.invalidate();
      this.#fright.semantic!.valueText = spokenReading(fright);
    }
    this.#showReadings();
  }

  #showReadings() {
    this.#sweetLabel.visible = this.#showValues || this.#sweetText === WORDS.unavailable;
    this.#frightLabel.visible = this.#showValues || this.#frightText === WORDS.unavailable;
  }

  #writeValue(g: CanvasRenderingContext2D, w: number, h: number, value: string) {
    write(g, value, w / 2, h / 2, { align: "center", size: TYPE.min, width: w, ink: "soft" });
  }

  #compareLayout(comparing: boolean) {
    if (comparing === this.#comparing) return;
    this.#comparing = comparing;
    if (this.root.w > 0) this.layout(this.root.w, this.root.h);
  }

  protected layout(w: number, h: number) {
    const { stacked, name, gauge } = smellRowGauges(w, h, this.#comparing);
    const nameHeight = stacked ? Math.min(25, h - 20) : h;
    const compact = stacked || name < 110;
    const icon = stacked ? Math.min(21, nameHeight) : w < 180 ? 17 : compact ? 23 : 30;
    const iconX = compact ? 4 : INSET;
    const iconY = (nameHeight - icon) / 2;
    const titleX = iconX + icon + (compact ? 1 : 6);
    this.#glass.place(0, 0, w, h);
    this.#icon.place(iconX, iconY, icon, icon);
    this.#badge.place(iconX + icon - 11, iconY + icon - 10, 14, 14);
    this.#check.place(iconX + icon - 11, iconY + icon - 10, 14, 14);
    this.#placeText(this.#title, titleX, 0, (stacked ? w - INSET : name) - titleX, nameHeight);
    const padding = w < 180 ? 1 : 3;
    const gaugeWidth = Math.max(1, gauge - 2 * padding);
    const gaugeY = stacked ? nameHeight : Math.max(0, (h - 28) / 2);
    const labelHeight = stacked ? 14 : 17;
    const trackY = this.#showValues ? gaugeY + labelHeight + (stacked ? 0 : 2) : (h - 9) / 2;
    const trackHeight = stacked ? Math.min(9, h - trackY) : 9;
    const labelY = this.#showValues ? gaugeY : (h - labelHeight) / 2;
    this.#placeText(this.#sweetLabel, name + padding, labelY, gaugeWidth, labelHeight);
    this.#placeText(this.#frightLabel, name + gauge + padding, labelY, gaugeWidth, labelHeight);
    this.#showReadings();
    this.#sweet.place(name + padding, trackY, gaugeWidth, trackHeight);
    this.#fright.place(name + gauge + padding, trackY, gaugeWidth, trackHeight);
  }

  #placeText(card: Card, x: number, y: number, w: number, h: number) {
    this.resize(card, w, h);
    card.place(x, y, w, h);
  }
}
