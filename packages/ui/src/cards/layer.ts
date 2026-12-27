// The UI layer: every quad the menus and HUD are made of, in drawing order,
// turned once a frame into one block of numbers for the GPU, which draws them
// all in one call. The legacy overlay (today's screens and HUD, drawn whole
// onto their own canvas) is its first quad, so they show as they always have
// while screens move over to cards one at a time.
//
// Once a frame `update` steps the springs, works out where everything is (as
// many numbers as there are quads, nothing allocated), gives whatever came on
// screen without a place on the atlas one, and draws whichever cards were
// marked dirty onto their pages. A pointer is mapped back
// through the same transforms to the card under it and the target drawn there.

import type { Hit } from "../hits.ts";
import { Atlas, AtlasImage } from "./atlas.ts";
import type { MakeCanvas, Paint } from "./atlas.ts";
import { Card, Picture, Quad, QuadKind, Sprite, Target } from "./quad.ts";

/** Floats a quad takes in the instance block, 7 vec4s. The order is the shader's (cards/shader.ts). */
export const QUAD_FLOATS = 28;
/** Below this opacity a quad isn't drawn at all. */
const UNSEEN = 0.002;

/** What a pointer found on a card: the target as drawn (card units), and where it is on the screen now. */
export type CardHit = {
  card: Card | Target;
  /** The target as recorded, in the card's own units. */
  hit: Hit;
  /** The same target as the screen sees it this frame: its bounding box, design units. */
  screen: Hit;
  /** The point in the card's units. */
  x: number;
  y: number;
};

export class UiLayer {
  readonly atlas: Atlas;
  /** Everything drawn, bottom first. Parents come before their children. */
  readonly quads: Quad[] = [];
  /** Today's overlay canvas, the whole screen, in texture slot 0. */
  readonly legacy = new Picture(0);
  /** The screen in design units, and in pixels. */
  width = 854;
  height = 480;
  pixelWidth = 854;
  pixelHeight = 480;
  /** The numbers for the GPU, QUAD_FLOATS a quad, and how many quads they hold. Replaced only when it must grow. */
  instances = new Float32Array(64 * QUAD_FLOATS);
  count = 0;
  /** Something was animating this frame. */
  moving = false;
  /** Cards drawn this frame. */
  drawn = 0;
  #hitsEnabled = true;
  readonly #found: CardHit;

  constructor(make: MakeCanvas, pageWidth?: number, pageHeight?: number) {
    this.atlas = new Atlas(make, pageWidth, pageHeight);
    this.legacy.originX = this.legacy.originY = 0;
    this.quads.push(this.legacy);
    const blank: Hit = { kind: "", index: 0, value: 0, x: 0, y: 0, w: 0, h: 0 };
    this.#found = { card: null as unknown as Card | Target, hit: blank, screen: { ...blank }, x: 0, y: 0 };
  }

  /** Targets are recorded only where something points: off on the Apple TV. */
  get hitsEnabled() {
    return this.#hitsEnabled;
  }
  set hitsEnabled(on: boolean) {
    this.#hitsEnabled = on;
    for (const image of this.atlas.images) image.hits.enabled = on;
  }

  /**
   * The screen is `width` × `height` design units shown at `pixelWidth` ×
   * `pixelHeight` pixels. Cards are drawn at its density, and drawn again if
   * that changed.
   */
  resize(width: number, height: number, pixelWidth: number, pixelHeight: number, pageWidth?: number, pageHeight?: number) {
    this.width = width;
    this.height = height;
    this.pixelWidth = pixelWidth;
    this.pixelHeight = pixelHeight;
    this.legacy.place(0, 0, width, height);
    this.atlas.rescale(pixelWidth / width, pageWidth, pageHeight);
  }

  /** Pixels per design unit. */
  get density() {
    return this.atlas.scale;
  }

  /** An image of its own for a card, `w` × `h` design units, drawn by `paint`, on top of the others (or of `parent`). */
  card(name: string, w: number, h: number, paint: Paint, parent: Quad | null = null): Card {
    const image = new AtlasImage(name, w, h, paint);
    image.hits.enabled = this.#hitsEnabled;
    this.atlas.add(image);
    return this.add(new Card(image), parent);
  }

  /** A card's content takes a new size (design units): it is placed again on its page and drawn again. */
  resizeCard(card: Card, w: number, h: number) {
    this.atlas.resize(card.image, w, h);
    card.w = w;
    card.h = h;
  }

  /** An image drawn once and shown by any number of sprites: an icon. */
  icon(name: string, w: number, h: number, paint: Paint): AtlasImage {
    const image = new AtlasImage(name, w, h, paint);
    image.hits.enabled = false;
    return this.atlas.add(image);
  }

  sprite(image: AtlasImage, parent: Quad | null = null): Sprite {
    return this.add(new Sprite(image), parent);
  }

  /**
   * Draws `quad` over everything so far, or, given a `parent`, in its space
   * over everything else inside it but under whatever was added after the
   * parent: a screen's later parts stay under the focus ring it added last.
   */
  add<Q extends Quad>(quad: Q, parent: Quad | null = null): Q {
    const quads = this.quads;
    quad.parent = parent;
    if (!parent) {
      quads.push(quad);
      return quad;
    }
    const at = quads.indexOf(parent);
    if (at < 0) throw new Error("A quad's parent must be in the layer first");
    let end = at + 1;
    while (end < quads.length && this.#within(quads[end], parent)) end++;
    quads.splice(end, 0, quad);
    return quad;
  }

  /** Takes a quad away, with everything inside it. A card gives its atlas space back. */
  remove(quad: Quad) {
    for (let i = this.quads.length - 1; i >= 0; i--) {
      const q = this.quads[i];
      if (q === this.legacy || !(q === quad || this.#within(q, quad))) continue;
      this.quads.splice(i, 1);
      if (q instanceof Card) this.atlas.remove(q.image);
    }
  }

  /** Brings a quad and what is inside it to the top. */
  raise(quad: Quad) {
    let moved = 0;
    for (let i = 0; i < this.quads.length - moved; ) {
      const q = this.quads[i];
      if (q !== this.legacy && (q === quad || this.#within(q, quad))) {
        this.quads.splice(i, 1);
        this.quads.push(q);
        moved++;
      } else i++;
    }
  }

  /** Once a frame: moves what is animating, draws what changed, and works out what the GPU draws. */
  update(dt: number) {
    let moving = false;
    const quads = this.quads;
    const atlas = this.atlas;
    atlas.frame++;
    for (let i = 0; i < quads.length; i++) if (quads[i].step(dt)) moving = true;
    this.moving = moving;
    this.#pack();
    // Something came on screen with no place on the atlas: it is placed, and drawn and shown this same frame.
    if (atlas.settle()) this.#pack();
    this.drawn = atlas.draw();
  }

  #pack() {
    const quads = this.quads;
    if (this.instances.length < quads.length * QUAD_FLOATS) {
      let n = this.instances.length / QUAD_FLOATS;
      while (n < quads.length) n *= 2;
      this.instances = new Float32Array(n * QUAD_FLOATS);
    }
    const f = this.instances;
    const snap = this.atlas.scale;
    let o = 0;
    let count = 0;
    for (let i = 0; i < quads.length; i++) {
      const q = quads[i];
      const p = q.parent;
      if (!q.visible || (p && p.culled)) {
        q.culled = true;
        continue;
      }
      // The local transform: about its origin, scaled and turned, then put in place.
      const ox = q.originX * q.w;
      const oy = q.originY * q.h;
      const cos = Math.cos(q.rotation) * q.scale;
      const sin = Math.sin(q.rotation) * q.scale;
      const tx = q.x + q.dx + ox - (cos * ox - sin * oy);
      const ty = q.y + q.dy + oy - (sin * ox + cos * oy);
      let opacity = q.opacity < 0 ? 0 : q.opacity > 1 ? 1 : q.opacity;
      if (p) {
        q.wa = p.wa * cos + p.wc * sin;
        q.wb = p.wb * cos + p.wd * sin;
        q.wc = -p.wa * sin + p.wc * cos;
        q.wd = -p.wb * sin + p.wd * cos;
        q.wx = p.wa * tx + p.wc * ty + p.wx;
        q.wy = p.wb * tx + p.wd * ty + p.wy;
        opacity *= p.wOpacity;
        if (p.clipChildren) {
          q.cx0 = Math.max(p.cx0, p.wx + Math.min(0, p.wa * p.w) + Math.min(0, p.wc * p.h));
          q.cy0 = Math.max(p.cy0, p.wy + Math.min(0, p.wb * p.w) + Math.min(0, p.wd * p.h));
          q.cx1 = Math.min(p.cx1, p.wx + Math.max(0, p.wa * p.w) + Math.max(0, p.wc * p.h));
          q.cy1 = Math.min(p.cy1, p.wy + Math.max(0, p.wb * p.w) + Math.max(0, p.wd * p.h));
        } else {
          q.cx0 = p.cx0;
          q.cy0 = p.cy0;
          q.cx1 = p.cx1;
          q.cy1 = p.cy1;
        }
      } else {
        q.wa = cos;
        q.wb = sin;
        q.wc = -sin;
        q.wd = cos;
        q.wx = tx;
        q.wy = ty;
        q.cx0 = q.cy0 = -1e6;
        q.cx1 = q.cy1 = 1e6;
      }
      q.wOpacity = opacity;
      // Square to the screen and at its own size, it lands on whole pixels, as crisp as it was drawn.
      if (q.wb === 0 && q.wc === 0 && Math.abs(q.wa - 1) < 1e-6 && Math.abs(q.wd - 1) < 1e-6) {
        q.wx = Math.round(q.wx * snap) / snap;
        q.wy = Math.round(q.wy * snap) / snap;
      }
      // Culled is whether it is seen, so whether it and what is inside it can be pointed at. An image
      // with no place on the atlas yet is still seen: it is placed as this frame settles.
      q.culled = opacity < UNSEEN;
      if (q.culled || q.kind === QuadKind.group) continue;
      let page = -1;
      let u0 = 0;
      let v0 = 0;
      let u1 = q.w;
      let v1 = q.h;
      if (q.kind === QuadKind.image) {
        if (q instanceof Picture) {
          page = q.page;
          u0 = q.u0;
          v0 = q.v0;
          u1 = q.u1;
          v1 = q.v1;
        } else {
          const image = (q as Card | Sprite).image;
          // Scrolled wholly out of what clips it (a list's far rows), it isn't on screen and needs no place.
          if (q.cx0 > -1e5 || q.cy0 > -1e5 || q.cx1 < 1e5 || q.cy1 < 1e5) {
            const ax = q.wa * q.w;
            const ay = q.wb * q.w;
            const bx = q.wc * q.h;
            const by = q.wd * q.h;
            if (q.wx + Math.max(0, ax) + Math.max(0, bx) <= q.cx0 || q.wx + Math.min(0, ax) + Math.min(0, bx) >= q.cx1
              || q.wy + Math.max(0, ay) + Math.max(0, by) <= q.cy0 || q.wy + Math.min(0, ay) + Math.min(0, by) >= q.cy1) continue;
          }
          this.atlas.show(image);
          if (image.page < 0) continue;
          page = image.page + 1;
          u0 = image.u0;
          v0 = image.v0;
          u1 = image.u1;
          v1 = image.v1;
        }
        if (page < 0) continue;
      }
      const pad = q.pad;
      f[o] = q.wa;
      f[o + 1] = q.wb;
      f[o + 2] = q.wc;
      f[o + 3] = q.wd;
      f[o + 4] = q.wx;
      f[o + 5] = q.wy;
      f[o + 6] = q.kind;
      f[o + 7] = page;
      f[o + 8] = -pad;
      f[o + 9] = -pad;
      f[o + 10] = q.w + pad;
      f[o + 11] = q.h + pad;
      f[o + 12] = u0;
      f[o + 13] = v0;
      f[o + 14] = u1;
      f[o + 15] = v1;
      f[o + 16] = q.tintR * opacity;
      f[o + 17] = q.tintG * opacity;
      f[o + 18] = q.tintB * opacity;
      f[o + 19] = opacity;
      f[o + 20] = q.cx0;
      f[o + 21] = q.cy0;
      f[o + 22] = q.cx1;
      f[o + 23] = q.cy1;
      f[o + 24] = q.radius;
      f[o + 25] = q.param;
      f[o + 26] = q.style;
      f[o + 27] = 0;
      o += QUAD_FLOATS;
      count++;
    }
    this.count = count;
  }

  /**
   * The card target under a point (design units) as the cards are on the
   * screen now: the topmost card's target there, or else the nearest within
   * `slop`, among the cards `owner` has (all of them if not given). A card
   * the point is on hides those under it, targets or not: a tap on a
   * dialog's blank glass doesn't press the button behind it. The legacy
   * overlay keeps its own hit map. The result is reused.
   */
  hitAt(x: number, y: number, slop = 0, owner?: string): CardHit | null {
    let best: Hit | null = null;
    let bestCard: Card | Target | null = null;
    let bestD = slop;
    let bx = 0;
    let by = 0;
    const quads = this.quads;
    for (let i = quads.length - 1; i >= 0; i--) {
      const q = quads[i];
      if (q.culled || !(q instanceof Card || q instanceof Target) || !q.hittable || q.wOpacity < 0.05 || (owner !== undefined && q.owner !== owner)) continue;
      if (x < q.cx0 - slop || x > q.cx1 + slop || y < q.cy0 - slop || y > q.cy1 + slop) continue;
      const det = q.wa * q.wd - q.wb * q.wc;
      if (Math.abs(det) < 1e-9) continue;
      const rx = x - q.wx;
      const ry = y - q.wy;
      const lx = (q.wd * rx - q.wc * ry) / det;
      const ly = (-q.wb * rx + q.wa * ry) / det;
      const k = Math.sqrt(Math.abs(det));
      const local = bestD / k;
      if (lx < -local || ly < -local || lx > q.w + local || ly > q.h + local) continue;
      const on = lx >= 0 && ly >= 0 && lx <= q.w && ly <= q.h && x >= q.cx0 && x < q.cx1 && y >= q.cy0 && y < q.cy1;
      const hit = q.hits.at(lx, ly, local);
      if (!hit) {
        if (on) break;
        continue;
      }
      const dx = Math.max(hit.x - lx, 0, lx - (hit.x + hit.w));
      const dy = Math.max(hit.y - ly, 0, ly - (hit.y + hit.h));
      const d = Math.hypot(dx, dy) * k;
      if (d === 0 || d < bestD || !best) {
        best = hit;
        bestCard = q;
        bestD = d;
        bx = lx;
        by = ly;
        if (d === 0) break;
      }
      if (on) break;
    }
    if (!best || !bestCard) return null;
    const out = this.#found;
    out.card = bestCard;
    out.hit = best;
    out.x = bx;
    out.y = by;
    const s = out.screen;
    s.kind = best.kind;
    s.id = best.id;
    s.index = best.index;
    s.value = best.value;
    const q = bestCard;
    const x0 = q.wa * best.x + q.wc * best.y + q.wx;
    const y0 = q.wb * best.x + q.wd * best.y + q.wy;
    const ax = q.wa * best.w;
    const ay = q.wb * best.w;
    const bxx = q.wc * best.h;
    const byy = q.wd * best.h;
    s.x = x0 + Math.min(0, ax) + Math.min(0, bxx);
    s.y = y0 + Math.min(0, ay) + Math.min(0, byy);
    s.w = Math.abs(ax) + Math.abs(bxx);
    s.h = Math.abs(ay) + Math.abs(byy);
    return out;
  }

  /** Where a point on the screen (design units) is in a quad's own units, as it is drawn now. */
  toLocal(quad: Quad, x: number, y: number, out: { x: number; y: number }) {
    const det = quad.wa * quad.wd - quad.wb * quad.wc || 1;
    const rx = x - quad.wx;
    const ry = y - quad.wy;
    out.x = (quad.wd * rx - quad.wc * ry) / det;
    out.y = (-quad.wb * rx + quad.wa * ry) / det;
    return out;
  }

  #within(q: Quad, ancestor: Quad) {
    for (let p = q.parent; p; p = p.parent) if (p === ancestor) return true;
    return false;
  }
}
