// Lessons in Play: the one lesson running, and what shows it (the objective
// strip, the mark in the world, the brain lens), from its start on the
// Lessons screen to the memory card at its end (ui/screens/lesson-result.ts).
// The game hands it the followed fly, its brain's rates and a way to ask the
// brain for its memory; everything it shows comes from those.

import { KENYON_CELLS_RATE, PAM_SWEET_RATE, PPL1_FRIGHT_RATE } from "@fly/brain";
import type { WidgetSemantics } from "@fly/ui";
import { SIZE, SPACE } from "@fly/ui";
import { kcGlow } from "../nerves/lens.ts";
import type { BrainLens } from "../nerves/lens.ts";
import type { LensBars, LessonStrip } from "../ui/shell/lesson-strip.ts";
import { LESSON_COLOR, LESSON_STRIP_H } from "../ui/shell/lesson-strip.ts";
import type { Frame, Pixels } from "../display.ts";
import type { HudLayout } from "../ui/layout.ts";
import type { LessonKind } from "./catalog.ts";
import type { LessonMark } from "./mark.ts";
import { STRINGS } from "../ui/strings.ts";
import { LESSON } from "./objective.ts";
import { LessonRun } from "./run.ts";
import type { LessonFly, LessonHost } from "./run.ts";

const RATES = { kc: KENYON_CELLS_RATE, sweet: PAM_SWEET_RATE, fright: PPL1_FRIGHT_RATE } as const;

export interface LessonsGame extends LessonHost {
  /** Puts sugar or the ball in the hand. */
  holdFor(kind: LessonKind): void;
  /** Back to Play, from wherever the lesson was chosen. */
  play(): void;
  /** Opens the memory card. */
  showResult(): void;
}

export class Lessons {
  run: LessonRun | null = null;
  readonly #game: LessonsGame;
  readonly #strip: LessonStrip;
  readonly #mark: LessonMark;
  readonly #lens: BrainLens;
  readonly #bars: LensBars;
  #resultShown = false;
  #layout: { frame: Frame; hud: HudLayout; pixels: Pixels; beside: boolean } | null = null;
  #settlingLens = false;
  /** The fly and the place the lesson began with: it is for them alone. */
  #fly: LessonFly | null = null;
  #place = "";
  #pairing = false;
  #pairings = 0;
  #announcement = "";

  get announcement() { return this.#announcement; }

  get accessMark(): WidgetSemantics | undefined {
    const run = this.run;
    if (run?.phase !== "running") return undefined;
    return {
      id: "lesson-mark", kind: "action",
      name: run.kind === "sweet" ? STRINGS.lesson.dropSugar : STRINGS.lesson.sendBall,
      description: run.canUseMark ? undefined : this.#fly?.body.onFeet ? STRINGS.lesson.waitBall : STRINGS.lesson.waitLand,
      disabled: !run.canUseMark,
    };
  }

  constructor(game: LessonsGame, strip: LessonStrip, mark: LessonMark, lens: BrainLens, bars: LensBars) {
    this.#game = game;
    this.#strip = strip;
    this.#mark = mark;
    this.#lens = lens;
    this.#bars = bars;
  }

  get stripPane() { return this.#strip.root.visible ? this.#strip.root : null; }

  get lens() {
    return this.#lens;
  }

  /** The brain lens's three rates, for assistive technology, while it shows: it is drawn apart from Play's own surface. */
  accessItems() {
    return this.#lens.alpha > 0 ? this.#bars.surface.describe() : [];
  }

  /** At the top in the middle, level with the badge where there's room beside it, else under it; the lens beside the fly. */
  layout(frame: Frame, hud: HudLayout, pixels: Pixels) {
    const half = this.#strip.widest / 2 || 160;
    const beside = hud.badge.x + hud.badge.w + 8 < hud.cx - half && hud.home.x - 8 > hud.cx + half;
    this.#strip.placeAt(hud.cx, beside ? hud.badge.y - 3 : hud.topClear, hud.width);
    this.#layout = { frame, hud, pixels, beside };
    this.#layoutLens();
  }

  #layoutLens() {
    if (!this.#layout) return;
    const { frame, hud, pixels, beside } = this.#layout;
    // The result has its own card. The lens can use the space the strip leaves.
    const topClear = beside ? hud.topClear : this.#settlingLens ? frame.safe.top
      : hud.topClear + LESSON_STRIP_H + SPACE.sm + SIZE.labelPill + SPACE.sm;
    // On a narrow phone, the result and the lens share an upright stack.
    const compact = this.#settlingLens && frame.aspect < 0.85 && frame.design.width < 380;
    this.#lens.layout(frame, { ...hud, topClear }, pixels, compact ? 0.65 : undefined);
    this.#bars.place(this.#lens.layoutNow.bars);
  }

  /** Whether a lesson is under way in the world (not yet at its card). */
  get running() {
    return this.run?.phase === "running";
  }

  start(smell: string, kind: LessonKind) {
    this.run?.dispose();
    const game = this.#game;
    this.#fly = game.fly();
    const run = (this.run = new LessonRun(game, smell, kind, RATES));
    // Play lays the camera out for the lesson's lens, so after the lesson exists.
    game.play();
    game.holdFor(kind);
    this.#resultShown = false;
    this.#place = "";
    this.#pairing = false;
    this.#pairings = 0;
    this.#announcement = "";
    this.#strip.begin(run.smell.icon, kind, STRINGS.flyBook.smells[smell as keyof typeof STRINGS.flyBook.smells] ?? smell);
  }

  /** Back in Play: the lesson ends here, and its card shows what it taught so far. */
  stop() {
    this.run?.stop();
  }

  again() {
    const run = this.run;
    if (run) this.start(run.smell.smell, run.kind);
  }

  /** The fly has gone somewhere else, or another fly is followed: the lesson is over, with nothing to show. */
  abandon() {
    if (!this.run) return;
    this.run.dispose();
    this.run = null;
    this.#announcement = "";
  }

  /**
   * Once a frame, after the nervous system's live glow. `playing`: Play is
   * current and the world is the fly's own. `pointing`: a pointer, which can
   * close the strip. A lesson running when another fly is followed, the fly
   * is carried somewhere else or sits at a table with others is given up.
   */
  update(dt: number, playing: boolean, pointing: boolean, fly: LessonFly, place: string, atTable: boolean, markInView: boolean) {
    const live = this.run?.phase === "running" || this.run?.phase === "settling";
    if (live) {
      if (!this.#place) this.#place = place;
      if (fly !== this.#fly || place !== this.#place || atTable) this.abandon();
    }
    const run = this.run;
    const running = run?.phase === "running";
    // Settling goes on under its card: the world, not Play, is what it waits on.
    if (run && (playing || run.phase === "settling")) run.update(dt);
    this.#strip.closable = pointing;
    if (run && running) {
      const objective = run.objective;
      if (objective.pairing && (run.kind === "fright" || !this.#pairing)) {
        this.#pairings++;
        this.#announcement = run.kind === "fright"
          ? STRINGS.lesson.ballCount(objective.progress, objective.goal) : STRINGS.lesson.sugarPairing(this.#pairings);
      }
      this.#pairing = objective.pairing;
      const wait = !fly.body.onFeet ? STRINGS.lesson.waitLand
        : !markInView ? STRINGS.lesson.waitView : run.canUseMark ? "" : STRINGS.lesson.waitBall;
      this.#strip.sync(objective, dt, wait);
    } else this.#strip.end();
    this.#mark.show(running && fly.body.onFeet && markInView ? run.mark : null, LESSON_COLOR[run?.kind ?? "sweet"]);
    this.#mark.update(dt);
    // The lens stays while it settles, beside the card: what the smell going away sets firing shows too.
    const settling = run?.phase === "settling" || run?.phase === "reading";
    if (settling !== this.#settlingLens && (settling || running)) {
      this.#settlingLens = settling;
      this.#layoutLens();
    }
    this.#lens.show((running && playing) || settling);
    const rates = this.#game.rates();
    this.#lens.update(dt, rates);
    if (this.#lens.alpha > 0) {
      this.#bars.sync(kcGlow(rates?.[RATES.kc] ?? 0), (rates?.[RATES.sweet] ?? 0) / LESSON.danFull, (rates?.[RATES.fright] ?? 0) / LESSON.danFull, this.#lens.alpha);
      this.#bars.update(dt);
    } else this.#bars.sync(0, 0, 0, 0);
    if (run && run.phase !== "running" && !this.#resultShown) {
      this.#resultShown = true;
      this.#game.showResult();
    }
  }

  /** What tests read. */
  publish(d: DOMStringMap) {
    const run = this.run;
    if (!run) {
      d.lesson = "";
      return;
    }
    const o = run.objective;
    d.lesson = `${run.smell.smell}:${run.kind}:${run.phase}`;
    d.lessonProgress = `${o.progress.toFixed(2)}/${o.goal}`;
    d.lessonState = `smell ${o.smelling ? 1 : 0} eligibility ${o.eligibility.toFixed(2)} stimulus ${o.stimulus ? 1 : 0} dopamine ${o.dopamine.toFixed(2)} swoops ${o.swoops} t ${o.elapsed.toFixed(1)} placed ${run.placed}`;
    d.lessonEnd = o.ended ?? "";
  }
}
