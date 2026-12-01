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

import { Button, COLOR, Gauge, Glass, IconBubble, LabelPill, MOTION, Scrim, SPACE, Sparkle, Surface, TYPE, Widget, press, write } from "@fly/ui";
import type { Card, GlyphSet, IconId, Kit, Quad, Sprite } from "@fly/ui";
import type { LensLayout } from "../../nerves/lens.ts";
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

const { spoken: SPOKEN, lens: LENS } = STRINGS.lesson;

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
  readonly #sweet: Gauge;
  readonly #ticks: readonly { track: Glass; check: Sprite }[];
  readonly #done: Sprite;
  readonly close: IconBubble;
  readonly #hint: LabelPill;
  readonly #hintGlyph: Sprite;
  #hintFor = 0;
  get hintPane() { return this.#hint.root.motion().opacity.target > 0 ? this.#hint.root : null; }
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
    this.#sweet = new Gauge(surface, "lesson-progress-sweet", { color: LESSON_COLOR.sweet, value: 0 }, this.root);
    this.#sweet.semantic = { name: SPOKEN.progress };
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
    this.#hintGlyph = layer.sprite(this.kit.icon("remote-click"), this.#hint.root);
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
    for (const [i, { track, check }] of this.#ticks.entries()) {
      track.visible = this.#fright;
      track.opacity = i === 0 ? 0.52 : 0.27;
      check.visible = false;
    }
    this.#sweet.root.visible = !this.#fright;
    this.#sweet.value = 0;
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
  sync(o: Objective, dt: number, wait: string, glyphs: GlyphSet | null = null) {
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
        const next = this.#ticks[o.progress];
        if (next) next.track.opacity = 0.52;
        press(tick.check, 3);
      } else press(this.#sweet.root, 2.5);
      press(this.#stimulus, 3);
      const s = this.#stimulus;
      this.#sparkle.burst(s.x + s.w / 2, s.y + s.h / 2, s.w / 2);
    }
    this.#progressShown = share;
    if (!this.#fright) this.#sweet.value = share;
    if (share >= 1 && this.#done.opacity === 0) {
      this.#done.opacity = 1;
      press(this.#done, 4);
    }
    if (!wait && this.#hintFor > 0) this.#hintFor -= dt;
    const hint = wait || this.#hintText;
    const glyph = wait ? null : glyphs;
    if (this.#hint.text !== hint || this.#hintGlyph.visible !== !!glyph) {
      this.#hint.text = hint;
      this.#hintGlyph.visible = !!glyph;
      this.#hint.padding = glyph ? 28 : SPACE.md;
      this.#placeHint();
    }
    if (glyph) this.#hintGlyph.image = this.kit.icon(glyph === "remote" ? "remote-click" : glyph === "pad" ? "pad-a" : "key-enter");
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
    this.#sweet.place(x, cy - 7, bar, 14);
    const step = bar / this.#ticks.length;
    this.#ticks.forEach(({ track, check }, i) => {
      const d = step - 3;
      track.radius = d / 2;
      track.place(x + i * step, cy - d / 2, d, d);
      check.place(x + i * step, cy - d / 2, d, d);
    });
    x += bar + SPACE.xs;
    this.#done.visible = !this.#fright;
    this.#done.place(x, cy - 12, 24, 24);
    x += this.#fright ? SPACE.sm : 24 + SPACE.sm;
    if (this.#closable) {
      this.close.place(x, cy - CLOSE / 2, CLOSE, CLOSE);
      x += CLOSE + SPACE.sm;
    }
    this.#width = x;
    this.#glass.place(0, 0, x, h);
    this.#glass.radius = h / 2;
    this.#placeHint();
  }

  #placeHint() {
    this.#hint.placeAt(this.#width / 2, H + SPACE.sm);
    this.#hintGlyph.place(8, 4, 22, 22);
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
    this.#hint.size = this.#compact ? TYPE.min : TYPE.label;
    this.#hint.maxWidth = Math.min(room, 300);
    this.layout(0, H);
    this.place(Math.round(cx - this.#width / 2), Math.round(y), this.#width, H);
  }
}

/** The lens's optically separate kit controls share the brain picture's opacity. */
export class LensBars {
  readonly surface: Surface;
  readonly details: Button;
  readonly #rates: readonly { meter: Gauge; icon: Sprite; glow: Scrim }[];

  constructor(kit: Kit) {
    const surface = (this.surface = new Surface(kit, "play"));
    const channels = [
      { id: "kc", label: LENS.smell, name: SPOKEN.kenyon, icon: "food-scent-drops", color: COLOR.gold },
      { id: "pam", label: LENS.reward, name: "PAM dopamine neurons", icon: "food-sugar", color: LESSON_COLOR.sweet },
      { id: "ppl1", label: LENS.fright, name: "PPL1 dopamine neurons", icon: "slot-ball", color: LESSON_COLOR.fright },
    ] as const;
    this.#rates = channels.map(({ id, label, name, icon, color }) => {
      const meter = new Gauge(surface, `lens-${id}`, { color, value: 0 });
      meter.semantic = { name: label, description: name, group: LENS.title };
      const glow = kit.layer.add(new Scrim(...rgb(color), 0), surface.content);
      const sprite = kit.layer.sprite(kit.icon(icon), surface.content);
      return { meter, glow, icon: sprite };
    });
    this.details = new Button(surface, "lens-details", { label: LENS.title, labelSize: TYPE.min, iconSize: 17 });
    this.details.semantic = { name: LENS.details, expanded: false };
    surface.root.visible = false;
  }

  place({ x, y, w, stacked, rows }: LensLayout) {
    this.surface.root.place(x, y, w, 0);
    this.details.place(6, 4, w - 12, Math.min(30, rows.y - 7));
    const labelWidth = 106;
    for (const [i, { meter, icon, glow }] of this.#rates.entries()) {
      const top = rows.y + i * rows.h;
      const cy = top + rows.h / 2 - 2;
      icon.place(rows.x, cy - 8, 16, 16);
      glow.place(rows.x - 2, cy - 10, 20, 20);
      glow.radius = 10;
      const meterBeside = !stacked || rows.h < 20;
      const meterLeft = meterBeside ? labelWidth : 22;
      meter.root.visible = rows.w - meterLeft >= 10;
      meter.place(rows.x + meterLeft, meterBeside ? cy - 3 : top + rows.h - 5, Math.max(1, rows.w - meterLeft), 6);
    }
  }

  sync(kc: number, pam: number, ppl: number, alpha: number, glyphs: GlyphSet | null) {
    const root = this.surface.root;
    root.visible = alpha > 0;
    root.opacity = alpha;
    if (!root.visible) return;
    this.#setRate(0, kc);
    this.#setRate(1, pam);
    this.#setRate(2, ppl);
    this.details.icon = glyphs === "remote" ? "remote-down" : glyphs === "keys" ? "key-arrows" : glyphs === "pad" ? "pad-dpad" : undefined;
  }

  #setRate(i: number, rate: number) {
    const { meter, glow } = this.#rates[i];
    meter.value = rate;
    glow.opacity = Math.min(1, rate) * 0.8;
  }
}
