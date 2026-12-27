import { Glass, Sprite } from "../../cards/quad.ts";
import type { Card, Quad } from "../../cards/quad.ts";
import { popIn, press } from "../../cards/transitions.ts";
import type { IconId } from "../../icons/index.ts";
import { LIFT, MOTION, RADIUS, SPACE, TYPE } from "../tokens.ts";
import { measure, write } from "../type.ts";
import { Widget } from "../widget.ts";
import type { Kit, Surface } from "../widget.ts";

export type CounterChipOptions = { icon?: IconId; iconSize?: number; text: string };

const CHIP_ICON = 22;

export class CounterChip extends Widget {
  readonly #glass = new Glass();
  readonly #card: Card;
  readonly #icon: Sprite | null;
  readonly #iconSize: number;
  #text: string;

  static widthFor(kit: Kit, { icon, iconSize = CHIP_ICON, text }: CounterChipOptions) {
    return 2 * SPACE.md + (icon ? iconSize + SPACE.sm : 0) + Math.ceil(measure(kit.g, text, TYPE.label));
  }

  protected override describeContents() { return { name: this.text, value: this.semantic?.name ? this.text : undefined, kind: "text" as const }; }

  constructor(surface: Surface, id: string, { icon, iconSize = CHIP_ICON, text }: CounterChipOptions, parent: Quad | null = null) {
    super(surface, id, parent, false);
    this.#text = text;
    this.#iconSize = iconSize;
    this.#glass.shadow = 0.5;
    this.layer.add(this.#glass, this.root);
    this.#icon = icon ? this.layer.sprite(this.kit.icon(icon), this.root) : null;
    this.#card = this.card("count", 1, 1, (g, w, h) => {
      write(g, this.#text, w / 2, h / 2, { size: TYPE.label, align: "center", width: w });
    });
    this.#card.hittable = false;
  }

  override get focusable() {
    return false;
  }

  set icon(id: IconId) {
    if (this.#icon) this.#icon.image = this.kit.icon(id);
  }

  get text() {
    return this.#text;
  }
  set text(value: string) {
    if (value === this.#text) return;
    this.#text = value;
    this.#card.invalidate();
    press(this.root, LIFT.press * 0.7);
  }

  protected layout(w: number, h: number) {
    this.#glass.place(0, 0, w, h);
    this.#glass.radius = RADIUS.chip;
    const d = Math.min(this.#iconSize, h);
    const x = SPACE.md + (this.#icon ? d + SPACE.sm : 0);
    const textWidth = Math.max(1, w - x - SPACE.md);
    this.#icon?.place(SPACE.md, (h - d) / 2, d, d);
    this.resize(this.#card, textWidth, h);
    this.#card.place(x, 0, textWidth, h);
  }
}

export type StarRowOptions = { count?: 1 | 2 | 3; score?: number };

const STAGGER = MOTION.spring.response / 4;
const STAR_SIZE = 28;

export class StarRow extends Widget {
  readonly #stars: Sprite[] = [];
  #score: number;
  #next = 0;
  #elapsed = 0;

  constructor(surface: Surface, id: string, { count = 3, score = 0 }: StarRowOptions = {}, parent: Quad | null = null) {
    super(surface, id, parent, false);
    this.#score = score;
    this.root.visible = false;
    const empty = this.kit.icon("star-empty");
    this.kit.icon("star");
    for (let i = 0; i < count; i++) {
      const star = this.layer.sprite(empty, this.root);
      star.motion();
      this.#stars.push(star);
    }
  }

  override get focusable() {
    return false;
  }

  show(score = this.#score) {
    this.#score = score;
    this.#elapsed = 0;
    for (let i = 0; i < this.#stars.length; i++) {
      const star = this.#stars[i];
      star.image = this.kit.icon(i < Math.round(score) ? "star" : "star-empty");
      star.visible = false;
    }
    this.root.visible = true;
    this.#pop(0);
    this.#next = 1;
  }

  hide() {
    this.root.visible = false;
  }

  override update(dt: number) {
    if (!this.root.visible || this.#next >= this.#stars.length) return;
    this.#elapsed += dt;
    while (this.#next < this.#stars.length && this.#elapsed >= this.#next * STAGGER) {
      this.#pop(this.#next++);
    }
  }

  protected layout(w: number, h: number) {
    const gap = SPACE.xs;
    const count = this.#stars.length;
    const d = Math.max(0, Math.min(STAR_SIZE, h, (w - gap * (count - 1)) / count));
    const x = (w - d * count - gap * (count - 1)) / 2;
    for (let i = 0; i < count; i++) this.#stars[i].place(x + i * (d + gap), (h - d) / 2, d, d);
  }

  #pop(index: number) {
    const star = this.#stars[index];
    star.visible = true;
    popIn(star, 0.56, MOTION.spring.response, MOTION.spring.damping);
  }
}
