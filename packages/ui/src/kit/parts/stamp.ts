import { Spring, Tween, linear } from "../../cards/motion.ts";
import { Glass, Group, Sprite, Target } from "../../cards/quad.ts";
import type { Card, Quad } from "../../cards/quad.ts";
import type { IconId } from "../../icons/index.ts";
import { uiPreferences } from "../../preferences.ts";
import { COLOR, MOTION, SPACE } from "../tokens.ts";
import { KIT_HIT, Widget } from "../widget.ts";
import type { Surface } from "../widget.ts";
import { Sparkle } from "./toast.ts";

export type StampOptions = { icon: IconId; earned?: boolean; focusable?: boolean };

const TEETH = 24;
const FALL_TIME = MOTION.land.response * 0.6;

export class StampEmblem extends Widget {
  readonly #face = new Group();
  readonly #glass = new Glass();
  readonly #card: Card;
  readonly #motif: Sprite;
  readonly #target: Target | null;
  #sparkle: Sparkle | null = null;
  readonly #fall = new Tween(1);
  readonly #squash = new Spring(1, MOTION.land.response, MOTION.land.damping);
  #earned: boolean;
  #approachStrength = 1;
  #impactScale = 0.86;
  #sparkleTravel = 1;

  protected override describeContents() { return { kind: this.onActivate ? "action" as const : "text" as const, description: this.earned ? "Earned" : "Unearned" }; }

  constructor(surface: Surface, id: string, { icon, earned = false, focusable = true }: StampOptions, parent: Quad | null = null) {
    super(surface, id, parent, focusable);
    this.#earned = earned;
    this.#face.originX = 0.5;
    this.#face.originY = 1;
    this.layer.add(this.#face, this.root);
    this.layer.add(this.#glass, this.#face);
    this.#glass.shadow = 0.7;
    this.#card = this.card("rim", 1, 1, (g, w) => this.#paint(g, w / 2), this.#face);
    this.#card.hittable = false;
    this.#motif = this.layer.sprite(this.kit.icon(icon), this.#face);
    this.#styleMotif();
    this.#target = focusable ? this.layer.add(new Target(), this.root) : null;
    if (this.#target) {
      this.#target.owner = surface.owner;
      this.#target.is(KIT_HIT, 0, 0, id);
    }
  }

  override get focusable() {
    return this.#target !== null && super.focusable;
  }

  get earned() {
    return this.#earned;
  }
  set earned(value: boolean) {
    if (value === this.#earned) return;
    this.#earned = value;
    this.#styleMotif();
    this.#card.invalidate();
  }

  land(strength = 1, impactScale = 0.86, sparkleTravel = 1) {
    this.#approachStrength = strength;
    this.#impactScale = impactScale;
    this.#sparkleTravel = sparkleTravel;
    if (uiPreferences.reduceMotion) {
      this.#fall.snap(1);
      this.#squash.snap(1);
      this.#approach(1);
      this.#sparkle?.clear();
      this.#face.motion().opacity.snap(0).to(1);
      return;
    }
    this.#sparkle ??= new Sparkle(this.kit, this.root);
    this.#sparkle.clear();
    this.#fall.snap(0).to(1, FALL_TIME, linear);
    this.#squash.snap(1);
    this.#approach(0);
  }

  override update(dt: number) {
    if (!this.#fall.settled) {
      if (uiPreferences.reduceMotion) {
        this.#fall.snap(1);
        this.#approach(1);
        return;
      }
      const remaining = FALL_TIME - this.#fall.elapsed;
      if (this.#fall.step(dt)) {
        this.#approach(this.#fall.value);
        return;
      }
      this.#approach(1);
      this.#squash.snap(this.#impactScale).to(1);
      this.#sparkle?.burst(this.root.w / 2, this.root.h / 2, this.#face.w * 0.42, this.#sparkleTravel);
      dt -= remaining;
    }
    if (!this.#squash.settled) {
      this.#squash.step(Math.max(0, dt));
      this.#face.scale = this.#squash.value;
    }
  }

  protected layout(w: number, h: number) {
    const d = Math.min(w, h);
    const x = (w - d) / 2;
    const y = (h - d) / 2;
    const inset = d * 0.045;
    this.ringRadius = d / 2;
    this.#face.place(x, y, d, d);
    this.#glass.place(inset, inset, d - 2 * inset, d - 2 * inset);
    this.#glass.radius = d / 2 - inset;
    this.resize(this.#card, d, d);
    this.#card.place(0, 0, d, d);
    this.#motif.place(d / 4, d / 4, d / 2, d / 2);
    this.#target?.place(x, y, d, d);
  }

  #approach(t: number) {
    const approach = (1 - t * t) * this.#approachStrength;
    this.#face.dy = -SPACE.xl * approach;
    this.#face.rotation = -0.16 * approach;
    this.#face.scale = 1 + 0.7 * approach;
  }

  #styleMotif() {
    const tint = this.#earned ? 1 : 0.62;
    this.#motif.tint(tint, tint, tint);
    this.#motif.opacity = this.#earned ? 1 : 0.4;
  }

  #paint(g: CanvasRenderingContext2D, center: number) {
    const rim = this.#earned ? COLOR.gold : COLOR.muted;
    const edge = this.#earned ? COLOR.goldDeep : COLOR.mutedInk;
    const toothStep = 2 * Math.PI / TEETH;
    const valley = center * 0.88;
    const crest = center * 1.02;
    g.beginPath();
    g.moveTo(center + valley, center);
    for (let i = 0; i < TEETH; i++) {
      const middle = (i + 0.5) * toothStep;
      const end = (i + 1) * toothStep;
      g.quadraticCurveTo(center + Math.cos(middle) * crest, center + Math.sin(middle) * crest, center + Math.cos(end) * valley, center + Math.sin(end) * valley);
    }
    g.closePath();
    g.moveTo(center * 1.79, center);
    g.arc(center, center, center * 0.79, 0, Math.PI * 2, true);
    g.fillStyle = rim;
    g.fill();
    g.beginPath();
    g.arc(center, center, center * 0.68, 0, Math.PI * 2);
    g.lineWidth = Math.max(1, center * 0.04);
    g.strokeStyle = edge;
    g.stroke();
  }
}
