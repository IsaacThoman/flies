// A tile: a square of glass with a picture on it, and its name in a small
// pill under it while it has focus or a pointer (the picture stands alone the
// rest of the time). Home's tiles, a notebook's entries, a palette's pieces.
// It can glow once, to say something new is inside.

import { Glass, Scrim, Sprite, Target } from "../../cards/quad.ts";
import type { Quad } from "../../cards/quad.ts";
import type { IconId } from "../../icons/index.ts";
import { LabelPill } from "./pill.ts";
import type { Rgb } from "../tokens.ts";
import { RADIUS, SIZE, SPACE } from "../tokens.ts";
import { KIT_HIT, Widget } from "../widget.ts";
import type { Surface } from "../widget.ts";

export type TileOptions = { icon: IconId; label: string; tint?: Rgb; /** The label shows all the time, not only on focus. */ labelled?: boolean };

export class Tile extends Widget {
  readonly glass = new Glass();
  readonly sprite: Sprite;
  readonly label: LabelPill;
  readonly #glow = new Scrim(0.5, 0.92, 1, 0);
  readonly #target = new Target();
  #labelled: boolean;
  #icon: IconId;

  protected override describeContents() { return { name: this.label.text }; }

  constructor(surface: Surface, id: string, options: TileOptions, parent: Quad | null = null) {
    super(surface, id, parent);
    this.#icon = options.icon;
    this.#labelled = options.labelled ?? false;
    if (options.tint) this.glass.tint(...options.tint);
    this.layer.add(this.#glow, this.root);
    this.layer.add(this.glass, this.root);
    this.sprite = this.layer.sprite(this.kit.icon(options.icon), this.root);
    this.#target.owner = surface.owner;
    this.layer.add(this.#target, this.root);
    this.#target.is(KIT_HIT, 0, 0, id);
    this.label = new LabelPill(this.kit, surface.owner, `${id}:label`, this.root, options.label);
    this.label.show(this.#labelled);
    this.#glow.motion().opacity.tune(0.9, 1);
  }

  get icon() {
    return this.#icon;
  }
  set icon(id: IconId) {
    if (id === this.#icon) return;
    this.#icon = id;
    this.sprite.image = this.kit.icon(id);
  }

  /** Its name shows all the time (where nothing hovers to show it: a touch screen), or only on focus and hover. */
  get labelled() {
    return this.#labelled;
  }
  set labelled(on: boolean) {
    if (on === this.#labelled) return;
    this.#labelled = on;
    this.restyle();
  }

  /** Glows once, softly, round its edge: something new is inside. */
  glow() {
    this.#glow.motion().opacity.snap(0.85).to(0);
  }

  protected layout(w: number, h: number) {
    const r = Math.min(RADIUS.tile, w * 0.2);
    this.ringRadius = r;
    this.glass.place(0, 0, w, h);
    this.glass.radius = r;
    this.#glow.place(-6, -6, w + 12, h + 12);
    this.#glow.radius = r + 6;
    this.#glow.feather = 10;
    const s = Math.round(Math.min(w, h) * (SIZE.tileIcon / SIZE.tile));
    this.sprite.place(Math.round((w - s) / 2), Math.round((h - s) / 2), s, s);
    this.#target.place(0, 0, w, h);
    this.label.placeAt(w / 2, h + SPACE.sm);
  }

  protected override restyle() {
    this.label.show(this.#labelled || this.focused || this.hovered);
  }
}
