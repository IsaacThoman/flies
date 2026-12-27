import { Glass, Scrim } from "../../cards/quad.ts";
import type { Quad } from "../../cards/quad.ts";
import type { UiLayer } from "../../cards/layer.ts";
import { GLASS } from "../tokens.ts";

/** The slider's track, progress fill and movable thumb. */
export class SlideTrack {
  readonly track = new Glass();
  readonly thumb = new Glass();
  readonly #fill = new Scrim(...GLASS.chosen, 0.9);

  constructor(layer: UiLayer, parent: Quad, jelly = false) {
    this.track.shadow = 0.4;
    this.track.solid = true;
    this.track.tint(...GLASS.housing);
    this.thumb.jelly = jelly;
    if (jelly) this.thumb.tint(...GLASS.jelly);
    this.thumb.shadow = 0.65;
    layer.add(this.track, parent);
    layer.add(this.#fill, parent);
    layer.add(this.thumb, parent);
  }

  place(x: number, centerY: number, width: number, height: number, diameter: number) {
    this.track.place(x, centerY - height / 2, width, height).radius = height / 2;
    this.thumb.place(x, centerY - diameter / 2, diameter, diameter).radius = diameter / 2;
  }

  move(fraction: number) {
    const width = (this.track.w - this.thumb.w) * fraction;
    const h = this.track.h;
    this.#fill.place(this.track.x, this.track.y, width + this.thumb.w / 2, h).radius = h / 2;
    this.#fill.visible = width > 0;
    this.thumb.dx = width;
  }
}
