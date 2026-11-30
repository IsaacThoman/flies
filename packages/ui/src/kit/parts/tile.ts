// A tile: a square of glass with a picture on it, and its name in a small
// pill under it while it has focus or a pointer (the picture stands alone the
// rest of the time). Home's tiles, a notebook's entries, a palette's pieces.
// It can glow once, to say something new is inside, and carry a small count
// of new things in its corner.

import { Glass, Scrim, Sprite, Target } from "../../cards/quad.ts";
import type { Card, Quad } from "../../cards/quad.ts";
import type { IconId } from "../../icons/index.ts";
import { LabelPill } from "./pill.ts";
import type { Rgb } from "../tokens.ts";
import { COLOR, GLASS, RADIUS, SIZE, SPACE, TYPE } from "../tokens.ts";
import { write } from "../type.ts";
import { KIT_HIT, Widget } from "../widget.ts";
import type { Surface } from "../widget.ts";

export type TileOptions = { icon: IconId; label: string; tint?: Rgb; /** The label shows all the time, not only on focus. */ labelled?: boolean };

const PIP = 30;

export class Tile extends Widget {
  readonly glass = new Glass();
  readonly sprite: Sprite;
  readonly label: LabelPill;
  readonly #glow = new Scrim(0.5, 0.92, 1, 0);
  readonly #target = new Target();
  #labelled: boolean;
  #icon: IconId;
  #pip: Scrim | null = null;
  #pipText: Card | null = null;
  #mark = "";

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

  /** A count of new things inside, on a small jelly pip at its corner (0: none). */
  mark(count: number) {
    const text = count > 0 ? count > 99 ? "99+" : String(count) : "";
    if (text === this.#mark) return;
    this.#mark = text;
    if (!this.#pip) {
      this.#pip = this.layer.add(new Scrim(...GLASS.jelly, 1), this.root);
      this.#pipText = this.card("pip", PIP, PIP, (g, w, h) => write(g, this.#mark, w / 2, h / 2 + 1, { size: TYPE.caption, color: COLOR.onJelly, align: "center", width: w - 4 }), this.root);
      this.#pipText.hittable = false;
      this.layout(this.root.w, this.root.h);
    }
    this.#pip.visible = this.#pipText!.visible = !!text;
    this.#pipText!.invalidate();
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
    if (this.#pip) {
      this.#pip.place(w - PIP * 0.7, -PIP * 0.3, PIP, PIP);
      this.#pip.radius = PIP / 2;
      this.#pipText!.place(w - PIP * 0.7, -PIP * 0.3, PIP, PIP);
    }
  }

  protected override restyle() {
    this.label.show(this.#labelled || this.focused || this.hovered);
  }
}
