// What the UI layer draws: quads. Each has a layout rectangle in design units
// (in its parent's space, if it has a parent) and a transform for motion on
// top of it: an offset, a scale and a turn about its origin, an opacity and a
// tint. Moving one only changes numbers sent to the GPU; nothing is drawn
// again. A Card shows its own atlas image, a Sprite a shared one (an icon);
// the rest are drawn by the shader alone: the soap-bubble focus ring, glass,
// a dimming scrim.

import { HitMap } from "../hits.ts";
import { Spring } from "./motion.ts";
import type { AtlasImage } from "./atlas.ts";

/** How the shader draws a quad. */
export const QuadKind = { image: 0, ring: 1, scrim: 2, glass: 3, group: 4 } as const;
export type QuadKind = (typeof QuadKind)[keyof typeof QuadKind];

/** The springs behind a quad's transition channels: offset, scale, turn and opacity, each starting where the quad is. */
export class QuadMotion {
  readonly dx: Spring;
  readonly dy: Spring;
  readonly scale: Spring;
  readonly rotation: Spring;
  readonly opacity: Spring;

  constructor(q: Quad) {
    this.dx = new Spring(q.dx);
    this.dy = new Spring(q.dy);
    this.scale = new Spring(q.scale);
    this.rotation = new Spring(q.rotation);
    this.opacity = new Spring(q.opacity, undefined, undefined, true);
  }
}

export class Quad {
  readonly kind: QuadKind;
  /** The layout rectangle, design units, in the parent's space (its top left is 0, 0). */
  x = 0;
  y = 0;
  w = 0;
  h = 0;
  /** What it scales and turns about, as a share of its size. */
  originX = 0.5;
  originY = 0.5;
  /** Motion on top of the layout: offset (design units), scale, turn (radians), opacity 0 to 1. */
  dx = 0;
  dy = 0;
  scale = 1;
  rotation = 0;
  opacity = 1;
  /** Multiplies its colour, 0 to 1 each. */
  tintR = 1;
  tintG = 1;
  tintB = 1;
  visible = true;
  /** Corner radius for the shader's shapes (design units). */
  radius = 0;
  parent: Quad | null = null;
  /** Its children are cut off at its own edges (as the screen sees them, square to it). */
  clipChildren = false;
  /** Made by `motion()`: from then on its springs own dx, dy, scale, rotation and opacity. */
  springs: QuadMotion | null = null;

  /** Where it is on the screen this frame, as the layer last worked it out. */
  wa = 1;
  wb = 0;
  wc = 0;
  wd = 1;
  wx = 0;
  wy = 0;
  wOpacity = 1;
  /** The clip it is drawn in, screen design units (x0, y0, x1, y1). */
  cx0 = -1e6;
  cy0 = -1e6;
  cx1 = 1e6;
  cy1 = 1e6;
  /** Not drawn this frame: hidden, transparent, or in a hidden parent. */
  culled = false;

  constructor(kind: QuadKind) {
    this.kind = kind;
  }

  /** Lays it out. */
  place(x: number, y: number, w: number, h: number) {
    this.x = x;
    this.y = y;
    this.w = w;
    this.h = h;
    return this;
  }

  tint(r: number, g: number, b: number) {
    this.tintR = r;
    this.tintG = g;
    this.tintB = b;
    return this;
  }

  /** Its transition springs, made the first time they're asked for. */
  motion(): QuadMotion {
    return (this.springs ??= new QuadMotion(this));
  }

  /** Steps whatever animates it. True while anything moved. */
  step(dt: number): boolean {
    const m = this.springs;
    if (!m) return false;
    let moving = false;
    if (!m.dx.settled || this.dx !== m.dx.value) {
      moving = m.dx.step(dt) || moving;
      this.dx = m.dx.value;
    }
    if (!m.dy.settled || this.dy !== m.dy.value) {
      moving = m.dy.step(dt) || moving;
      this.dy = m.dy.value;
    }
    if (!m.scale.settled || this.scale !== m.scale.value) {
      moving = m.scale.step(dt) || moving;
      this.scale = m.scale.value;
    }
    if (!m.rotation.settled || this.rotation !== m.rotation.value) {
      moving = m.rotation.step(dt) || moving;
      this.rotation = m.rotation.value;
    }
    if (!m.opacity.settled || this.opacity !== m.opacity.value) {
      moving = m.opacity.step(dt) || moving;
      this.opacity = m.opacity.value;
    }
    return moving;
  }

  /** Extra room the shader draws outside the layout rectangle (a ring's glint, glass's shadow). */
  get pad() {
    return 0;
  }

  /** A second number for the shader. */
  get param() {
    return 0;
  }

  /** A third: which variant of its shape. */
  get style() {
    return 0;
  }
}

/** Draws nothing itself: holds other quads, to move, fade or clip them together. */
export class Group extends Quad {
  constructor() {
    super(QuadKind.group);
    this.originX = this.originY = 0;
  }
}

/** A card: its own picture on an atlas page, drawn again only when `invalidate`d. */
export class Card extends Quad {
  readonly image: AtlasImage;
  /** Its targets take a pointer. */
  hittable = true;
  /** The screen it belongs to (a ScreenId), as the legacy hit map's owner says whose targets those are. */
  owner = "";

  constructor(image: AtlasImage) {
    super(QuadKind.image);
    this.image = image;
    this.w = image.w;
    this.h = image.h;
  }

  /** Its content changed: it is drawn again (and only its pixels uploaded) before the next frame. */
  invalidate() {
    this.image.dirty = true;
  }

  get hits() {
    return this.image.hits;
  }
}

/**
 * Draws nothing: takes a pointer over its whole rectangle, as one target. A
 * bubble or a tile is shader glass and a shared icon, with no card of its own
 * to record a target on.
 */
export class Target extends Quad {
  readonly hits = new HitMap();
  hittable = true;
  owner = "";
  #kind = "";
  #index = 0;
  #value = 0;
  #id = "";

  constructor() {
    super(QuadKind.group);
    this.originX = this.originY = 0;
  }

  /** What it is to a pointer. */
  is(kind: string, index = 0, value = 0, id = "") {
    this.#kind = kind;
    this.#index = index;
    this.#value = value;
    this.#id = id;
    this.#record();
    return this;
  }

  override place(x: number, y: number, w: number, h: number) {
    super.place(x, y, w, h);
    this.#record();
    return this;
  }

  #record() {
    this.hits.begin(this.owner);
    this.hits.add(this.#kind, 0, 0, this.w, this.h, this.#index, this.#value, this.#id);
  }
}

/** A shared picture (an icon from the icon atlas) at any size. */
export class Sprite extends Quad {
  image: AtlasImage;
  /** Reads the picture's alpha as ink, so a silhouette shares its artwork. */
  silhouette = false;

  override get style() { return this.silhouette ? 1 : 0; }

  constructor(image: AtlasImage) {
    super(QuadKind.image);
    this.image = image;
    this.w = image.w;
    this.h = image.h;
  }
}

/** A whole texture of its own (the legacy overlay's canvas, in slot 0). */
export class Picture extends Quad {
  page: number;
  u0 = 0;
  v0 = 0;
  u1 = 1;
  v1 = 1;

  constructor(page: number) {
    super(QuadKind.image);
    this.page = page;
  }
}

/** How far the ring and its glint reach past what it surrounds. */
export const RING_PAD = 16;

/**
 * The soap-bubble focus ring round a rectangle: an iridescent rim with a glint
 * running round it, all in the shader, so its shimmer costs no drawing. It
 * glides to what it is sent to with springs.
 */
export class FocusRing extends Quad {
  readonly sx = new Spring(0, 0.28);
  readonly sy = new Spring(0, 0.28);
  readonly sw = new Spring(0, 0.28);
  readonly sh = new Spring(0, 0.28);
  readonly sr = new Spring(0, 0.28);
  /** Seconds added to the clock for its shimmer, so two rings don't shimmer as one. */
  phase = 0;

  constructor() {
    super(QuadKind.ring);
  }

  /** Surrounds x, y, w × h (corner radius r), gliding there, or at once with `jump`. */
  focus(x: number, y: number, w: number, h: number, r: number, jump = false) {
    if (jump) {
      this.sx.snap(x);
      this.sy.snap(y);
      this.sw.snap(w);
      this.sh.snap(h);
      this.sr.snap(r);
    } else {
      this.sx.to(x);
      this.sy.to(y);
      this.sw.to(w);
      this.sh.to(h);
      this.sr.to(r);
    }
    this.x = this.sx.value;
    this.y = this.sy.value;
    this.w = this.sw.value;
    this.h = this.sh.value;
    this.radius = this.sr.value;
    return this;
  }

  override step(dt: number) {
    let moving = super.step(dt);
    if (!this.sx.settled) moving = this.sx.step(dt) || moving;
    if (!this.sy.settled) moving = this.sy.step(dt) || moving;
    if (!this.sw.settled) moving = this.sw.step(dt) || moving;
    if (!this.sh.settled) moving = this.sh.step(dt) || moving;
    if (!this.sr.settled) moving = this.sr.step(dt) || moving;
    this.x = this.sx.value;
    this.y = this.sy.value;
    this.w = this.sw.value;
    this.h = this.sh.value;
    this.radius = this.sr.value;
    return moving;
  }

  override get pad() {
    return RING_PAD;
  }

  override get param() {
    return this.phase;
  }
}

/** A flat, soft-edged shape in one colour: a scrim that dims what is under it. `feather` softens its edge (design units). */
export class Scrim extends Quad {
  feather = 0;

  constructor(r = 0, g = 0, b = 0, opacity = 0.4) {
    super(QuadKind.scrim);
    this.tint(r, g, b);
    this.opacity = opacity;
  }

  override get pad() {
    return this.feather;
  }

  override get param() {
    return this.feather;
  }
}

/** How far glass's shadow reaches below and round it. */
export const GLASS_PAD = 14;

/**
 * A pane of glass, drawn by the shader: a near-white body lighter at the top,
 * a soft gloss, a thin aqua rim and a bright inner edge, with a soft shadow;
 * or, as `jelly`, the primary action's aqua. It frosts nothing behind it
 * (that would mean reading the world back), so it reads as glass by its
 * light. The tint colours its body; `shadow` 0 to 1.
 */
export class Glass extends Quad {
  shadow = 1;
  jelly = false;
  /** Nearly opaque, for a card read over a busy world (a dialog). */
  solid = false;

  constructor() {
    super(QuadKind.glass);
    this.tint(0.97, 0.99, 1);
    this.radius = 16;
  }

  override get style() {
    return this.jelly ? 1 : this.solid ? 2 : 0;
  }

  override get pad() {
    return GLASS_PAD;
  }

  override get param() {
    return this.shadow;
  }
}
