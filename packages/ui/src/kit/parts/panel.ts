// A flat housing with an optional title. Only its controls take focus.

import { Glass } from "../../cards/quad.ts";
import type { Card, Quad } from "../../cards/quad.ts";
import { write } from "../type.ts";
import { GLASS, RADIUS, SPACE, TYPE } from "../tokens.ts";
import { Widget } from "../widget.ts";
import type { Surface } from "../widget.ts";

export type PanelOptions = { title?: string; radius?: number; shadow?: number };

export class Panel extends Widget {
  readonly glass = new Glass();
  readonly #title: Card | null = null;
  #text: string;

  constructor(surface: Surface, id: string, options: PanelOptions = {}, parent: Quad | null = null) {
    super(surface, id, parent, false);
    this.#text = options.title ?? "";
    this.glass.solid = true;
    this.glass.tint(...GLASS.housing);
    this.glass.radius = options.radius ?? RADIUS.panel;
    this.glass.shadow = options.shadow ?? 1;
    this.layer.add(this.glass, this.root);
    if (options.title !== undefined) {
      this.#title = this.card("title", 1, 1, (g, w, h) => write(g, this.#text, SPACE.xl, h / 2, { size: TYPE.heading, width: w - 2 * SPACE.xl }));
    }
  }

  /** Where its content starts below the title, if it has one. */
  get top() {
    return this.#title ? SPACE.lg + TYPE.heading * 1.6 : SPACE.lg;
  }

  set title(value: string) {
    if (value === this.#text) return;
    this.#text = value;
    this.#title?.invalidate();
  }

  protected layout(w: number, h: number) {
    this.glass.place(0, 0, w, h);
    if (this.#title) {
      const th = TYPE.heading * 1.6;
      this.resize(this.#title, w, th);
      this.#title.place(0, SPACE.lg, w, th);
    }
  }
}
