import { Spring } from "../../cards/motion.ts";
import { Glass, Scrim, Sprite, Target } from "../../cards/quad.ts";
import type { Quad } from "../../cards/quad.ts";
import type { IconId } from "../../icons/index.ts";
import { COLOR, MOTION, SIZE, SPACE } from "../tokens.ts";
import { KIT_HIT, Widget } from "../widget.ts";
import type { Surface } from "../widget.ts";

export type GaugeOptions = { icon?: IconId; color: string; value: number; focusable?: boolean; minFill?: number };

const unit = (value: number) => Math.min(1, Math.max(0, value));

export class Gauge extends Widget {
  readonly #track = new Glass();
  readonly #fill: Scrim;
  readonly #gloss = new Scrim(1, 1, 1, 0.32);
  readonly #bubble: Glass | null;
  readonly #icon: Sprite | null;
  readonly #target: Target | null;
  readonly #amount: Spring;
  #marker: Scrim | null = null;
  #markedValue: number | null = null;
  #fillWidth = 0;
  readonly #minFill: number;

  protected override describeContents() { return { kind: "meter" as const, min: 0, max: 100, value: Math.round(this.value * 100) }; }

  constructor(surface: Surface, id: string, { icon, color, value, focusable = false, minFill = 0 }: GaugeOptions, parent: Quad | null = null) {
    super(surface, id, parent, focusable);
    this.#minFill = minFill;
    this.#amount = new Spring(unit(value), MOTION.settle.response, MOTION.settle.damping);
    const hex = /^#(?:[0-9a-f]{3,4}|[0-9a-f]{6}|[0-9a-f]{8})$/i.test(color) ? color.slice(1) : COLOR.aqua.slice(1);
    const rgba = hex.length < 5 ? hex.replace(/./g, (digit) => digit + digit) : hex;
    const rgb = Number.parseInt(rgba.slice(0, 6), 16);
    const opacity = rgba.length === 8 ? Number.parseInt(rgba.slice(6), 16) / 255 : 1;
    this.#fill = new Scrim((rgb >> 16) / 255, ((rgb >> 8) & 255) / 255, (rgb & 255) / 255, opacity);
    this.#track.shadow = icon ? 0.55 : 0.15;
    this.layer.add(this.#track, this.root);
    this.layer.add(this.#fill, this.root);
    this.#gloss.feather = 2;
    this.layer.add(this.#gloss, this.root);
    this.#bubble = icon ? this.layer.add(new Glass(), this.root) : null;
    this.#icon = icon ? this.layer.sprite(this.kit.icon(icon), this.root) : null;
    if (this.#bubble) this.#bubble.shadow = 0.35;
    this.#target = focusable ? this.layer.add(new Target(), this.root) : null;
    if (this.#target) {
      this.#target.owner = surface.owner;
      this.#target.is(KIT_HIT, 0, 0, id);
    }
  }

  override get focusable() {
    return this.#target !== null && super.focusable;
  }

  get value() {
    return this.#amount.target;
  }
  set value(value: number) {
    const next = unit(value);
    if (next === this.#amount.target) return;
    this.#amount.to(next);
    // A change below the spring's settling threshold can still have a visible tick.
    if (this.#minFill && this.#amount.settled) this.#sizeFill();
  }

  /** A reference point on the same scale as the moving fill. */
  set marker(value: number | null) {
    if (value === this.#markedValue) return;
    this.#markedValue = value;
    this.#marker ??= this.layer.add(new Scrim(0.09, 0.23, 0.36, 0.8), this.root);
    this.#placeMarker();
  }

  override update(dt: number) {
    if (this.#amount.settled) return;
    this.#amount.step(dt);
    this.#sizeFill();
  }

  protected layout(w: number, h: number) {
    const d = this.#bubble ? Math.min(w, h, SIZE.pill) : 0;
    const inset = this.#bubble ? SPACE.xs : 2;
    const trackHeight = Math.min(h, SPACE.xl);
    const trackY = (h - trackHeight) / 2;
    this.ringRadius = Math.min(h, w) / 2;
    this.#track.place(d / 2, trackY, w - d / 2, trackHeight);
    this.#track.radius = trackHeight / 2;
    this.#fill.place(d + inset, trackY + inset, 0, Math.max(0, trackHeight - 2 * inset));
    this.#fillWidth = Math.max(0, w - d - 2 * inset);
    this.#sizeFill();
    this.#placeMarker();
    if (this.#bubble) this.#bubble.place(0, (h - d) / 2, d, d).radius = d / 2;
    const picture = Math.round(d * 1.5 * SIZE.bubbleIcon / SIZE.bubble);
    this.#icon?.place((d - picture) / 2, (h - picture) / 2, picture, picture);
    this.#target?.place(0, 0, w, h);
  }

  #placeMarker() {
    if (!this.#marker) return;
    const value = this.#markedValue;
    this.#marker.visible = value !== null && this.#fillWidth > 0;
    if (value === null || !this.#marker.visible) return;
    const x = this.#fill.x + this.#fillWidth * unit(value);
    this.#marker.place(x - 0.75, this.#fill.y - 1, 1.5, this.#fill.h + 2);
    this.#marker.radius = 0.75;
  }

  #sizeFill() {
    const width = this.#fillWidth * unit(this.#amount.value);
    const minimum = this.value > 0 ? Math.min(this.#minFill, this.#fillWidth) : 0;
    this.#fill.w = Math.max(width, minimum);
    this.#fill.radius = Math.min(this.#fill.w, this.#fill.h) / 2;
    this.#fill.visible = this.#fill.w > 0 && this.#fill.h > 0;
    const inset = 2;
    const glossWidth = Math.max(0, this.#fill.w - 2 * inset);
    const height = Math.max(0, this.#fill.h / 2 - inset);
    this.#gloss.place(this.#fill.x + inset, this.#fill.y + inset, glossWidth, height);
    this.#gloss.radius = Math.min(glossWidth, height) / 2;
    this.#gloss.visible = this.#fill.visible && glossWidth > 0 && height > 0;
  }
}
