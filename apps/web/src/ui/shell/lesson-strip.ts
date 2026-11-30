// A lesson's objective in Play (docs/design.md, "Lessons"): one small pill of
// glass at the top, never over the fly. The smell, the sugar or the ball, and
// how far the lesson has come, each an icon, lit by what really happens
// (lessons/objective.ts):
//
//   (smell)  +  (sugar | ball)   [progress]
//    ▔▔▔▔ the smell's Kenyon cells' eligibility, draining over τ
//
// The smell's bubble lights while the smell is at its antennae; the bar under
// it is the eligibility the brain's rule uses, full while its Kenyon cells
// fire and draining about 2 s after. The sugar's or the ball's bubble lights
// while it is tasted or swooping, and glows with the dopamine neurons' rate.
// A pairing pops the progress bar. Only quads move: nothing here is drawn
// again while a lesson runs.

import { COLOR, Gauge, Glass, IconBubble, LabelPill, MOTION, Scrim, SPACE, Sparkle, Surface, TYPE, Widget, press, write } from "@fly/ui";
import type { Card, IconId, Kit, Quad, Sprite } from "@fly/ui";
import type { LessonKind } from "../../lessons/catalog.ts";
import { LESSON } from "../../lessons/objective.ts";
import type { Objective } from "../../lessons/objective.ts";
import { STRINGS } from "../strings.ts";

const H = 52;
const BUBBLE = 40;
const ICON = 30;
const BAR = 88;
const BAR_COMPACT = 52;
const CLOSE = 34;
const ELIGIBLE_H = 6;
/** Seconds the hint under the strip shows at the start. */
const HINT_FOR = 6;

const rgb = (hex: string): [number, number, number] => {
  const n = parseInt(hex.slice(1, 7), 16);
  return [((n >> 16) & 255) / 255, ((n >> 8) & 255) / 255, (n & 255) / 255];
};

const SPOKEN = STRINGS.lesson.spoken;

export const LESSON_COLOR: Readonly<Record<LessonKind, string>> = { sweet: COLOR.hunger, fright: COLOR.sleep };

export class LessonStrip extends Widget {
  readonly #glass = new Glass();
  readonly #smellGlow: Scrim;
  readonly #smell: Sprite;
  readonly #eligibility: Gauge;
  readonly #plus: Card;
  readonly #stimulusGlow: Scrim;
  readonly #stimulus: Sprite;
  readonly #sparkle: Sparkle;
  /** One bar for each kind, in its colour. */
  readonly #bars: Readonly<Record<LessonKind, Gauge>>;
  readonly #ticks: readonly { track: Glass; check: Sprite }[];
  readonly #done: Sprite;
  readonly close: IconBubble;
  readonly #hint: LabelPill;
  #hintFor = 0;
  #hintText = "";
  #fright = false;
  #progressShown = 0;
  #closable = false;
  /** What the strip last said it was showing (bits: smelling, the sugar or ball, dopamine). */
  #spoken = -1;
  #width = 0;
  /** On a narrow screen: a shorter bar, closer to the rest. */
  #compact = false;

  constructor(surface: Surface, parent: Quad | null) {
    super(surface, "lesson", parent, false);
    const layer = this.layer;
    this.#glass.shadow = 0.7;
    layer.add(this.#glass, this.root);
    this.#smellGlow = layer.add(new Scrim(...rgb(COLOR.aqua), 0), this.root);
    this.#smellGlow.motion().opacity.tune(MOTION.fade);
    this.#smell = layer.sprite(this.kit.icon("food-banana"), this.root);
    this.#eligibility = new Gauge(surface, "lesson-eligibility", { color: COLOR.aqua, value: 0 }, this.root);
    this.#eligibility.semantic = { name: SPOKEN.eligible };
    this.#plus = this.card("plus", 16, 24, (g, w, h) => write(g, "+", w / 2, h / 2, { size: TYPE.emphasis, ink: "soft", align: "center" }));
    this.#plus.hittable = false;
    this.#stimulusGlow = layer.add(new Scrim(1, 1, 1, 0), this.root);
    this.#stimulus = layer.sprite(this.kit.icon("food-sugar"), this.root);
    this.#bars = {
      sweet: new Gauge(surface, "lesson-progress-sweet", { color: LESSON_COLOR.sweet, value: 0 }, this.root),
      fright: new Gauge(surface, "lesson-progress-fright", { color: LESSON_COLOR.fright, value: 0 }, this.root),
    };
    for (const bar of Object.values(this.#bars)) bar.semantic = { name: SPOKEN.progress };
    this.#ticks = Array.from({ length: LESSON.fright.goal }, () => {
      const track = layer.add(new Glass(), this.root);
      track.jelly = true;
      track.shadow = 0;
      track.tint(...rgb(LESSON_COLOR.fright));
      const check = layer.sprite(this.kit.icon("check"), this.root);
      return { track, check };
    });
    this.#done = layer.sprite(this.kit.icon("check"), this.root);
    this.close = new IconBubble(surface, "lesson-close", { icon: "close" }, this.root);
    this.close.semantic = { name: SPOKEN.end };
    // The strip itself is read as the lesson's name and what is happening now.
    this.semantic = { kind: "text", name: "", description: "" };
    this.close.root.visible = false;
    // For a pointer only: the remote, keys and a pad end a lesson with Back, and Select in Play is the hand's.
    surface.focus.remove(this.close);
    this.#hint = new LabelPill(this.kit, surface.owner, "lesson:hint", this.root);
    this.#sparkle = new Sparkle(this.kit, this.root, 8);
    this.root.visible = false;
    this.root.motion().opacity.tune(MOTION.fade);
  }

  /** Its width as laid out, design units, and as wide as it gets, with the close button. */
  get width() {
    return this.#width;
  }
  get widest() {
    return this.#width + (this.#closable ? 0 : CLOSE + SPACE.sm);
  }

  /** A lesson begins: its smell (named `name`), sugar or the ball. */
  begin(icon: IconId, kind: LessonKind, name: string) {
    this.semantic!.name = kind === "sweet" ? STRINGS.lessons.sweet(name) : STRINGS.lessons.fright(name);
    this.#spoken = -1;
    this.#smell.image = this.kit.icon(icon);
    this.#stimulus.image = this.kit.icon(kind === "sweet" ? "food-sugar" : "slot-ball");
    this.#stimulusGlow.tint(...rgb(LESSON_COLOR[kind]));
    this.#fright = kind === "fright";
    for (const { track, check } of this.#ticks) {
      track.visible = this.#fright;
      track.opacity = 0.27;
      check.visible = false;
    }
    for (const k of ["sweet", "fright"] as const) {
      this.#bars[k].root.visible = k === kind;
      this.#bars[k].root.opacity = k === "fright" ? 0 : 1;
      this.#bars[k].value = 0;
    }
    this.#eligibility.value = 0;
    this.#progressShown = 0;
    this.#done.opacity = 0;
    this.#hintText = kind === "sweet" ? STRINGS.lesson.hintSweet : STRINGS.lesson.hintFright;
    this.#hintFor = HINT_FOR;
    this.root.visible = true;
    this.root.opacity = 0;
    this.root.motion().opacity.to(1);
    this.relayout();
  }

  /** No lesson runs: it fades away, and once gone takes no taps. Once a frame. */
  end() {
    if (!this.root.visible) return;
    if (this.root.motion().opacity.target === 0) {
      if (this.root.opacity < 0.01) this.root.visible = false;
      return;
    }
    this.root.motion().opacity.to(0);
    this.#hint.show(false);
    this.#hintFor = 0;
  }

  /** A pointer can close it; the remote has Back. */
  set closable(on: boolean) {
    if (on === this.#closable) return;
    this.#closable = on;
    this.close.root.visible = on;
    this.relayout();
  }

  /** Once a frame, from the objective. */
  sync(o: Objective, dt: number, wait: string) {
    // What is happening, for assistive technology, put in words only when it changes.
    const now = (o.smelling ? 1 : 0) | (o.stimulus ? 2 : 0) | (o.dopamine * LESSON.danFull > LESSON.danOn ? 4 : 0);
    if (now !== this.#spoken || (this.#fright && o.share !== this.#progressShown)) {
      this.#spoken = now;
      this.semantic!.description = [o.smelling && SPOKEN.smelling, o.stimulus && (o.kind === "sweet" ? SPOKEN.tasting : SPOKEN.swooping), now & 4 && SPOKEN.dopamine, this.#fright && STRINGS.lesson.ballProgress(o.progress, o.goal)].filter(Boolean).join(". ");
    }
    this.#smellGlow.opacity = o.smelling ? 0.22 + 0.3 * o.eligibility : 0.3 * o.eligibility;
    this.#eligibility.value = o.eligibility;
    const lit = o.stimulus ? 0.28 : 0;
    this.#stimulusGlow.opacity = Math.max(lit, 0.85 * o.dopamine);
    this.#stimulus.opacity = o.stimulus || o.dopamine > 0.05 ? 1 : 0.55;
    // A swoop's pairing is one step; sugar's fills as it goes, popping at each third: a pairing is seen where it lands, by the sugar or the ball.
    const share = o.share;
    if (o.kind === "fright" ? share > this.#progressShown : Math.floor(share * 3) > Math.floor(this.#progressShown * 3)) {
      const tick = this.#fright ? this.#ticks[o.progress - 1] : null;
      if (tick) {
        tick.track.opacity = 0.85;
        tick.check.visible = true;
        press(tick.check, 3);
      } else press(this.#bars.sweet.root, 2.5);
      press(this.#stimulus, 3);
      const s = this.#stimulus;
      this.#sparkle.burst(s.x + s.w / 2, s.y + s.h / 2, s.w / 2);
    }
    this.#progressShown = share;
    this.#bars[o.kind].value = share;
    if (share >= 1 && this.#done.opacity === 0) {
      this.#done.opacity = 1;
      press(this.#done, 4);
    }
    if (!wait && this.#hintFor > 0) this.#hintFor -= dt;
    const hint = wait || this.#hintText;
    if (this.#hint.text !== hint) {
      this.#hint.text = hint;
      this.#hint.placeAt(this.#width / 2, H + SPACE.sm);
    }
    this.#hint.show(!!wait || (this.#hintFor > 0 && this.root.opacity > 0.5));
  }

  protected layout(_w: number, h: number) {
    let x = SPACE.md;
    const cy = h / 2;
    this.#smellGlow.place(x, cy - BUBBLE / 2 - 2, BUBBLE, BUBBLE);
    this.#smellGlow.radius = BUBBLE / 2;
    this.#smell.place(x + (BUBBLE - ICON) / 2, cy - ICON / 2 - 2, ICON, ICON);
    this.#eligibility.place(x + 4, h - ELIGIBLE_H - 4, BUBBLE - 8, ELIGIBLE_H);
    x += BUBBLE + SPACE.xs;
    this.#plus.place(x, cy - 12, 16, 24);
    x += 16 + SPACE.xs;
    this.#stimulusGlow.place(x, cy - BUBBLE / 2, BUBBLE, BUBBLE);
    this.#stimulusGlow.radius = BUBBLE / 2;
    this.#stimulus.place(x + (BUBBLE - ICON) / 2, cy - ICON / 2, ICON, ICON);
    x += BUBBLE + SPACE.xs;
    x += this.#compact ? SPACE.xs : SPACE.md;
    const bar = this.#fright ? (this.#compact ? 76 : 102) : this.#compact ? BAR_COMPACT : BAR;
    this.#bars.sweet.place(x, cy - 7, bar, 14);
    const step = bar / this.#ticks.length;
    this.#ticks.forEach(({ track, check }, i) => {
      const d = step - 3;
      track.radius = d / 2;
      track.place(x + i * step, cy - d / 2, d, d);
      check.place(x + i * step, cy - d / 2, d, d);
    });
    x += bar + SPACE.xs;
    this.#done.place(x, cy - 12, 24, 24);
    x += 24 + SPACE.sm;
    if (this.#closable) {
      this.close.place(x, cy - CLOSE / 2, CLOSE, CLOSE);
      x += CLOSE + SPACE.sm;
    }
    this.#width = x;
    this.#glass.place(0, 0, x, h);
    this.#glass.radius = h / 2;
    this.#hint.placeAt(x / 2, h + SPACE.sm);
  }

  /** Lays it out again at its place, its width following what it shows. */
  relayout() {
    const r = this.root;
    this.layout(r.w, H);
    const cx = r.x + r.w / 2;
    this.place(Math.round(cx - this.#width / 2), r.y, this.#width, H);
  }

  /** Centred on `cx`, its top at `y`, in a screen `room` wide. */
  placeAt(cx: number, y: number, room: number) {
    this.#compact = room < 400;
    this.layout(0, H);
    this.place(Math.round(cx - this.#width / 2), Math.round(y), this.#width, H);
  }
}

export const LESSON_STRIP_H = H;

/**
 * The brain lens's three rates as bars, over the lens's glass (nerves/lens.ts):
 * the Kenyon cells on the lens's own log scale, and PAM and PPL1 on the
 * display's 20 Hz. Springs move them; nothing is drawn again.
 */
export class LensBars {
  /** Their own, for the lens shows over a lesson's card as well as in Play. */
  readonly surface: Surface;
  readonly #kc: Gauge;
  readonly #pam: Gauge;
  readonly #ppl: Gauge;
  readonly #all: readonly Gauge[];

  constructor(kit: Kit) {
    const surface = (this.surface = new Surface(kit, "lens"));
    // The Kenyon cells' bar in the gold their mushroom bodies glow with in the picture; PAM's and PPL1's in their lessons' colours.
    this.#kc = new Gauge(surface, "lens-kc", { color: COLOR.gold, value: 0 }, null);
    this.#pam = new Gauge(surface, "lens-pam", { color: LESSON_COLOR.sweet, value: 0 }, null);
    this.#ppl = new Gauge(surface, "lens-ppl1", { color: LESSON_COLOR.fright, value: 0 }, null);
    this.#kc.semantic = { name: SPOKEN.kenyon, group: "Brain lens" };
    this.#pam.semantic = { name: "PAM", group: "Brain lens" };
    this.#ppl.semantic = { name: "PPL1", group: "Brain lens" };
    this.#all = [this.#kc, this.#pam, this.#ppl];
    for (const g of this.#all) {
      g.root.visible = false;
      g.root.motion().opacity.tune(MOTION.fade);
    }
  }

  /** By the lens's picture: each row's top, its left and width, design units, and whether its name is before it or over it. */
  place(bars: { x: number; y: number; w: number; row: number; names: "before" | "over" }) {
    const thick = Math.min(10, bars.row * 0.55);
    this.#all.forEach((g, i) => g.place(bars.x, bars.y + (i + 1) * bars.row - thick - (bars.names === "over" ? 4 : (bars.row - thick) / 2), bars.w, thick));
  }

  /** Each a 0 to 1 share, as the lens glows; `alpha` the lens's own. */
  sync(kc: number, pam: number, ppl: number, alpha: number) {
    this.#kc.value = kc;
    this.#pam.value = pam;
    this.#ppl.value = ppl;
    for (const g of this.#all) {
      g.root.visible = alpha > 0.01;
      g.root.opacity = alpha;
    }
  }

  update(dt: number) {
    this.surface.update(dt);
  }
}
