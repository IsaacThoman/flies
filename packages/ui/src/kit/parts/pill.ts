// A small caption under a tile or in a tooltip.
// It comes and goes by itself (a fade and a short rise) and is never a
// target: it says what the thing it belongs to is.

import { Glass, Group } from "../../cards/quad.ts";
import type { Card, Quad } from "../../cards/quad.ts";
import type { Kit } from "../widget.ts";
import { measure, write } from "../type.ts";
import { GLASS, MOTION, RADIUS, SIZE, SPACE, TYPE } from "../tokens.ts";

export class LabelPill {
  readonly root = new Group();
  readonly #glass = new Glass();
  readonly #card: Card;
  readonly #kit: Kit;
  #text = "";
  #shown = false;
  /** Its widest, design units: longer labels are cut with an ellipsis. */
  maxWidth = 220;
  size: number = TYPE.label;
  height: number = SIZE.labelPill;
  padding: number = SPACE.md;

  constructor(kit: Kit, owner: string, name: string, parent: Quad, text = "") {
    this.#kit = kit;
    this.#text = text;
    const layer = kit.layer;
    this.root.originX = 0.5;
    this.root.originY = 0;
    layer.add(this.root, parent);
    this.#glass.solid = true;
    this.#glass.tint(...GLASS.housing);
    this.#glass.shadow = 0.6;
    layer.add(this.#glass, this.root);
    this.#card = layer.card(`${owner}:${name}`, 1, 1, (g, w, h) => write(g, this.#text, w / 2, h / 2, { size: this.size, align: "center", width: w - 2 * this.padding }), this.root);
    this.#card.owner = owner;
    this.#card.hittable = false;
    this.root.opacity = 0;
    const m = this.root.motion();
    m.opacity.tune(MOTION.fade);
    m.dy.tune(MOTION.lift);
  }

  get width() {
    return Math.min(this.maxWidth, Math.ceil(measure(this.#kit.g, this.#text, this.size)) + 2 * this.padding + 4);
  }

  get text() {
    return this.#text;
  }
  set text(value: string) {
    if (value === this.#text) return;
    this.#text = value;
    this.#card.invalidate();
  }

  /** Centred on `cx`, its top at `y`, in its parent. */
  placeAt(cx: number, y: number) {
    const w = this.width;
    const h = this.height;
    this.root.place(Math.round(cx - w / 2), Math.round(y), w, h);
    this.#glass.place(0, 0, w, h);
    this.#glass.radius = RADIUS.control;
    this.#kit.layer.resizeCard(this.#card, w, h);
    this.#card.place(0, 0, w, h);
    return this;
  }

  show(on: boolean) {
    if (on === this.#shown) return;
    this.#shown = on;
    const m = this.root.motion();
    m.opacity.to(on ? 1 : 0);
    if (on) m.dy.snap(-6).to(0);
  }
}
