// A round glass bubble holding one icon: a Ring slot, the In-hand bubble, a
// Home or Back button for a pointer. Colour, if any, tints the glass for
// meaning (what you hold), never for decoration.

import { Glass, Sprite, Target } from "../../cards/quad.ts";
import type { Quad } from "../../cards/quad.ts";
import type { IconId } from "../../icons/index.ts";
import { LabelPill } from "./pill.ts";
import type { Rgb } from "../tokens.ts";
import { SIZE, SPACE } from "../tokens.ts";
import { KIT_HIT, Widget } from "../widget.ts";
import type { Surface } from "../widget.ts";

/** `label`: its name, in a pill under it while it has focus or a pointer. */
export type BubbleOptions = { icon: IconId; tint?: Rgb; jelly?: boolean; label?: string; labelAbove?: boolean };

export class IconBubble extends Widget {
  readonly glass = new Glass();
  readonly sprite: Sprite;
  readonly #target = new Target();
  #label: LabelPill | null = null;
  readonly #labelAbove: boolean;
  #icon: IconId;

  protected override describeContents() { return { name: this.label }; }

  constructor(surface: Surface, id: string, options: BubbleOptions, parent: Quad | null = null) {
    super(surface, id, parent);
    this.#icon = options.icon;
    this.#labelAbove = options.labelAbove ?? false;
    this.glass.jelly = options.jelly ?? false;
    if (options.tint) this.glass.tint(...options.tint);
    this.layer.add(this.glass, this.root);
    this.sprite = this.layer.sprite(this.kit.icon(options.icon), this.root);
    this.#target.owner = surface.owner;
    this.layer.add(this.#target, this.root);
    this.#target.is(KIT_HIT, 0, 0, id);
    if (options.label) this.label = options.label;
  }

  get label() {
    return this.#label?.text ?? "";
  }
  set label(text: string) {
    this.#label ??= new LabelPill(this.kit, this.surface.owner, `${this.id}:label`, this.root);
    this.#label.text = text;
    this.#placeLabel();
  }

  get icon() {
    return this.#icon;
  }
  set icon(id: IconId) {
    if (id === this.#icon) return;
    this.#icon = id;
    this.sprite.image = this.kit.icon(id);
  }

  protected layout(w: number, h: number) {
    const d = Math.min(w, h);
    this.ringRadius = d / 2;
    this.glass.place((w - d) / 2, (h - d) / 2, d, d);
    this.glass.radius = d / 2;
    const s = Math.round(d * (SIZE.bubbleIcon / SIZE.bubble));
    this.sprite.place(Math.round((w - s) / 2), Math.round((h - s) / 2), s, s);
    this.#target.place(0, 0, w, h);
    this.#placeLabel();
  }

  protected override restyle() {
    this.#label?.show(!!this.#label.text && (this.focused || this.hovered));
  }

  #placeLabel() {
    const r = this.root;
    if (this.#label && r.w > 0) this.#label.placeAt(r.w / 2, this.#labelAbove ? -SIZE.labelPill - SPACE.sm : r.h + SPACE.sm);
  }
}
