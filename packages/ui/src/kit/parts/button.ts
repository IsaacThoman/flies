// A jelly pill button: the primary action in aqua jelly, anything else in
// clear glass. A few words and, if it helps, an icon before them, or only an
// icon (a chevron to go on).

import { Glass, Sprite } from "../../cards/quad.ts";
import type { Card, Quad } from "../../cards/quad.ts";
import type { IconId } from "../../icons/index.ts";
import { measure, write } from "../type.ts";
import { GLASS, SIZE, SPACE, TYPE } from "../tokens.ts";
import { Widget } from "../widget.ts";
import type { Kit, Surface } from "../widget.ts";

export type ButtonOptions = { label?: string; icon?: IconId; primary?: boolean; labelSize?: number; iconSize?: number };

const ICON = 28;

export class Button extends Widget {
  readonly glass = new Glass();
  readonly #card: Card;
  #icon: Sprite | null = null;
  #iconId: IconId | undefined;
  #label: string;
  readonly #labelSize: number;
  readonly #iconSize: number;
  readonly #iconGap: number;
  readonly primary: boolean;

  /** The width a button with these contents wants, design units. */
  static widthFor(kit: Kit, options: ButtonOptions) {
    const text = options.label ? Math.ceil(measure(kit.g, options.label, options.labelSize ?? TYPE.emphasis)) : 0;
    const icon = options.icon ? (options.iconSize ?? ICON) + (text ? options.iconSize === undefined ? SPACE.sm : SPACE.xs : 0) : 0;
    return Math.max(SIZE.pill, text + icon + 2 * SPACE.xl);
  }

  protected override describeContents() { return { name: this.label }; }

  constructor(surface: Surface, id: string, options: ButtonOptions, parent: Quad | null = null) {
    super(surface, id, parent);
    this.#label = options.label ?? "";
    this.#labelSize = options.labelSize ?? TYPE.emphasis;
    this.#iconSize = options.iconSize ?? ICON;
    this.#iconGap = options.iconSize === undefined ? SPACE.sm : SPACE.xs;
    this.primary = options.primary ?? false;
    this.glass.jelly = this.primary;
    if (this.primary) this.glass.tint(...GLASS.jelly);
    this.layer.add(this.glass, this.root);
    this.#iconId = options.icon;
    this.#icon = options.icon ? this.layer.sprite(this.kit.icon(options.icon), this.root) : null;
    this.#card = this.card("label", 1, 1, (g, w, h, hits) => {
      if (this.#label) {
        const x = this.#iconId ? this.#iconSize + this.#iconGap : 0;
        const pad = this.#labelSize < TYPE.emphasis ? SPACE.xs : SPACE.lg;
        write(g, this.#label, (w + x) / 2, h / 2 + 1, { size: this.#labelSize, ink: this.primary ? "onJelly" : "ink", align: "center", width: w - x - 2 * pad });
      }
      this.target(hits, 0, 0, w, h);
    });
  }

  get label() {
    return this.#label;
  }
  set label(value: string) {
    if (value === this.#label) return;
    this.#label = value;
    this.#card.invalidate();
  }

  get icon() {
    return this.#iconId;
  }
  set icon(value: IconId | undefined) {
    if (value === this.#iconId) return;
    this.#iconId = value;
    if (value) {
      const image = this.kit.icon(value);
      this.#icon ??= this.layer.sprite(image, this.root);
      this.#icon.image = image;
    }
    if (this.#icon) this.#icon.visible = value !== undefined;
    this.#card.invalidate();
    if (this.root.w > 0) this.layout(this.root.w, this.root.h);
  }

  protected layout(w: number, h: number) {
    this.ringRadius = h / 2;
    this.glass.place(0, 0, w, h);
    this.glass.radius = h / 2;
    this.resize(this.#card, w, h);
    this.#card.place(0, 0, w, h);
    if (this.#icon) {
      const d = this.#iconSize;
      const text = this.#label ? Math.ceil(measure(this.kit.g, this.#label, this.#labelSize)) + this.#iconGap : 0;
      const x = (w - d - text) / 2;
      this.#icon.place(Math.round(x), Math.round((h - d) / 2), d, d);
    }
  }
}
