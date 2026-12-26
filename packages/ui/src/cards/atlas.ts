// The pages the cards are drawn on. A page is one shared 2D canvas, uploaded
// as one texture; each card (and each icon) owns a rectangle of it and is
// drawn there, with the kit's usual drawing, only when its content changes.
// What was drawn is noted as dirty rectangles, so only those pixels are
// uploaded: on the Apple TV an upload costs by the byte, and a whole 720p
// canvas a frame costs it a quarter of its frame rate.
//
// The pages are a cache of what is on screen, not a home for every card the
// game has made: every screen builds its cards once and keeps them while
// hidden, and at a phone's density three pages hold only a few screens'
// worth. So a card takes a place while there is room, and when one on screen
// has none, places of cards not on screen are taken back, least recently
// shown first; it is drawn again when it next shows. Failing that the pages
// are packed again from scratch, and failing that the card is drawn at a
// lower density, softer but there. A card on screen is never left undrawn.

import { HitMap } from "../hits.ts";
import { ShelfPacker } from "./packer.ts";

/** A 2D canvas, as the browser and the Apple TV host both make them. */
export type AtlasCanvas = { width: number; height: number; getContext(type: "2d"): CanvasRenderingContext2D | null };
export type MakeCanvas = (width: number, height: number) => AtlasCanvas;

/** Draws an image's content in its own design units, 0 to `w` across and 0 to `h` down, recording its targets in `hits`. */
export type Paint = (g: CanvasRenderingContext2D, w: number, h: number, hits: HitMap) => void;

/** Pages after the legacy canvas: the shader samples at most four textures, and the first is the legacy overlay's. */
export const MAX_PAGES = 3;
/** Clear pixels round each image, so filtering never reaches a neighbour. */
const GUTTER = 1;
/** Dirty rectangles kept per page before they are merged into one. */
const MAX_DIRTY = 8;
/** The densities, as fractions of the atlas's, a card is tried at when the pages can't hold it at full density. */
const FALLBACK = [0.75, 0.5, 0.35, 0.25];

type Rect = { x: number; y: number; w: number; h: number };

export class AtlasPage {
  readonly index: number;
  readonly canvas: AtlasCanvas;
  readonly g: CanvasRenderingContext2D;
  readonly packer: ShelfPacker;
  /** Everything must be uploaded (a new page, or a new size). */
  full = true;
  /** Rectangles drawn since the last upload, pixels. */
  readonly dirty: Rect[] = [];
  dirtyCount = 0;
  #merged = false;

  constructor(index: number, canvas: AtlasCanvas) {
    this.index = index;
    this.canvas = canvas;
    const g = canvas.getContext("2d");
    if (!g) throw new Error("No 2D canvas for a card atlas page");
    this.g = g;
    this.packer = new ShelfPacker(canvas.width, canvas.height);
    for (let i = 0; i < MAX_DIRTY; i++) this.dirty.push({ x: 0, y: 0, w: 0, h: 0 });
  }

  /** Notes pixels as drawn. Past MAX_DIRTY rectangles, they all become one round them. */
  mark(x: number, y: number, w: number, h: number) {
    if (this.full) return;
    if (!this.#merged && this.dirtyCount < MAX_DIRTY) {
      const r = this.dirty[this.dirtyCount++];
      r.x = x;
      r.y = y;
      r.w = w;
      r.h = h;
      return;
    }
    const r = this.dirty[0];
    let x0 = Math.min(r.x, x);
    let y0 = Math.min(r.y, y);
    let x1 = Math.max(r.x + r.w, x + w);
    let y1 = Math.max(r.y + r.h, y + h);
    for (let i = 1; i < this.dirtyCount; i++) {
      const d = this.dirty[i];
      x0 = Math.min(x0, d.x);
      y0 = Math.min(y0, d.y);
      x1 = Math.max(x1, d.x + d.w);
      y1 = Math.max(y1, d.y + d.h);
    }
    r.x = x0;
    r.y = y0;
    r.w = x1 - x0;
    r.h = y1 - y0;
    this.dirtyCount = 1;
    this.#merged = true;
  }

  /** The uploader took what was dirty. */
  uploaded() {
    this.full = false;
    this.dirtyCount = 0;
    this.#merged = false;
  }
}

/** A rectangle of a page with something drawn in it: a card's content, or an icon. */
export class AtlasImage {
  /** Its size in design units. */
  w: number;
  h: number;
  paint: Paint;
  readonly hits = new HitMap();
  /** Who drew the targets in `hits`, for the hit map's owner. */
  readonly name: string;
  dirty = true;
  /** Where it is: page (-1 when it has none: not shown since it was taken back, or never), pixels. */
  page = -1;
  px = 0;
  py = 0;
  pw = 0;
  ph = 0;
  /** Its content on its page, 0 to 1. */
  u0 = 0;
  v0 = 0;
  u1 = 0;
  v1 = 0;
  /** Pixels per design unit it is drawn at: the atlas's, or less when the pages had no room for it at that; -1 when it fitted at none, until it changes size. */
  scale = 0;
  /** The atlas frame it was last on screen in, so the longest unseen go first. */
  shown = -1;
  /** Times drawn, for tests and the gallery's readout. */
  draws = 0;

  constructor(name: string, w: number, h: number, paint: Paint) {
    this.name = name;
    this.w = w;
    this.h = h;
    this.paint = paint;
  }
}

/** What the atlas has had to do to keep what is on screen drawn, all told: a long session's health. */
export type AtlasStats = {
  /** Places taken back from cards not on screen. */
  evicted: number;
  /** Times the pages were packed again from scratch. */
  repacks: number;
  /** Cards on screen drawn below the atlas's density, now. */
  reduced: number;
  /** Times a card was placed below the atlas's density. */
  lowered: number;
  /** Times a card on screen could not be placed at all, even at the lowest density. Never, unless a card is far larger than a page. */
  failed: number;
};

/** All the pages, and every image on them. */
export class Atlas {
  readonly pages: AtlasPage[] = [];
  readonly images: AtlasImage[] = [];
  /** Pixels per design unit the images are drawn at. */
  scale = 1;
  pageWidth: number;
  pageHeight: number;
  /** Images drawn, all told. */
  draws = 0;
  /** Counts the layer's frames, for `shown`: the layer moves it on as each frame begins. */
  frame = 0;
  readonly stats: AtlasStats = { evicted: 0, repacks: 0, reduced: 0, lowered: 0, failed: 0 };
  #make: MakeCanvas;
  #warned = false;
  /** Shown this frame with no place. */
  readonly #wanting: AtlasImage[] = [];
  /** A place was given back since cards were drawn below density or found no place, so they may fit now. */
  #roomFreed = false;
  /** Some card shown found no place at any density. */
  #unplaced = false;
  /** Placed cards not on screen this frame, least recently shown first: made once a frame, only when one is needed. */
  #stale: AtlasImage[] | null = null;
  #scratch: CanvasRenderingContext2D | null = null;
  readonly #place = { x: 0, y: 0 };

  constructor(make: MakeCanvas, pageWidth = 2048, pageHeight = 1024) {
    this.#make = make;
    this.pageWidth = pageWidth;
    this.pageHeight = pageHeight;
  }

  /** Bytes the pages take, as canvases; the GPU holds as many again as textures. */
  get bytes() {
    return this.pages.length * this.pageWidth * this.pageHeight * 4;
  }

  /** Adds an image, placed now if there is room; otherwise it is placed when it is first shown. */
  add(image: AtlasImage) {
    this.images.push(image);
    this.#allocate(image, this.scale);
    return image;
  }

  /** Takes an image off its page for good. */
  remove(image: AtlasImage) {
    const i = this.images.indexOf(image);
    if (i < 0) return;
    this.images.splice(i, 1);
    this.#release(image);
  }

  /** The image's content changed size (design units): it gets a new place and is drawn again. */
  resize(image: AtlasImage, w: number, h: number) {
    if (image.w === w && image.h === h) return;
    const placed = image.page >= 0;
    this.#release(image);
    image.w = w;
    image.h = h;
    image.dirty = true;
    image.scale = 0;
    if (placed) this.#allocate(image, this.scale);
  }

  /**
   * Draws at a new density (pixels per design unit), on pages of a new size:
   * everything is placed and drawn again. The screen changed resolution.
   */
  rescale(scale: number, pageWidth = this.pageWidth, pageHeight = this.pageHeight) {
    if (scale === this.scale && pageWidth === this.pageWidth && pageHeight === this.pageHeight) return;
    this.scale = scale;
    const resized = pageWidth !== this.pageWidth || pageHeight !== this.pageHeight;
    this.pageWidth = pageWidth;
    this.pageHeight = pageHeight;
    if (resized) this.pages.length = 0;
    this.#clear();
    // What was on screen most recently is placed first; what doesn't fit waits until it shows.
    const ordered = [...this.images].sort((a, b) => b.shown - a.shown || b.h - a.h);
    for (const image of ordered) this.#allocate(image, scale);
  }

  /**
   * The image is on screen this frame (the layer calls this as it packs). It
   * is kept from being taken back, and one with no place is placed at `settle`.
   */
  show(image: AtlasImage) {
    if (image.shown === this.frame) return;
    image.shown = this.frame;
    if (image.page < 0 && image.scale >= 0) this.#wanting.push(image);
  }

  /**
   * Places what was shown this frame with no place, taking places back from
   * what isn't on screen, packing again, or lowering the density, as each
   * fails in turn. Returns whether anything was placed, so must be drawn and
   * packed again.
   */
  settle(): boolean {
    const wanting = this.#wanting;
    let placed = false;
    if (wanting.length > 0) {
      wanting.sort((a, b) => b.h * b.w - a.h * a.w);
      for (const image of wanting) if (image.page < 0 && this.#makeRoom(image)) placed = true;
      wanting.length = 0;
      this.#stale = null;
    } else if (this.#roomFreed && (this.stats.reduced > 0 || this.#unplaced)) {
      placed = this.#restore();
    }
    return placed;
  }

  /** Draws every image marked dirty. Returns how many were. */
  draw(): number {
    let n = 0;
    // This scan runs even on a clean frame. Avoid an iterator result per
    // image on the television's non-JIT JavaScriptCore.
    for (let i = 0; i < this.images.length; i++) {
      const image = this.images[i];
      if (!image.dirty) continue;
      if (image.page < 0) {
        // Shown with no place at all: its targets are still recorded, so it can be pressed.
        if (image.shown === this.frame) this.#recordHits(image);
        continue;
      }
      const page = this.pages[image.page];
      const g = page.g;
      const s = image.scale;
      g.save();
      g.setTransform(1, 0, 0, 1, 0, 0);
      g.clearRect(image.px, image.py, image.pw, image.ph);
      g.beginPath();
      g.rect(image.px, image.py, image.pw, image.ph);
      g.clip();
      g.setTransform(s, 0, 0, s, image.px + GUTTER, image.py + GUTTER);
      g.globalAlpha = 1;
      image.hits.begin(image.name);
      image.paint(g, image.w, image.h, image.hits);
      g.restore();
      page.mark(image.px, image.py, image.pw, image.ph);
      image.dirty = false;
      image.draws++;
      n++;
    }
    this.draws += n;
    return n;
  }

  /** Gives an image shown with no place one; true if it got one. */
  #makeRoom(image: AtlasImage): boolean {
    if (this.#allocate(image, this.scale)) return true;
    // Least recently shown first, until it fits.
    const stale = (this.#stale ??= this.images.filter((other) => other.page >= 0 && other.shown < this.frame).sort((a, b) => a.shown - b.shown));
    for (const other of stale) {
      if (other.page < 0) continue;
      this.#release(other);
      this.stats.evicted++;
      if (this.#allocate(image, this.scale)) return true;
    }
    // Everything placed is on screen: the shelves may still be ragged, so pack them again, tallest first.
    this.stats.repacks++;
    this.#clear();
    const ordered = this.images.filter((other) => other.shown === this.frame).sort((a, b) => b.h - a.h || b.w - a.w);
    const left: AtlasImage[] = [];
    for (const other of ordered) if (!this.#allocate(other, this.scale)) left.push(other);
    for (const other of left) this.#reduce(other);
    return image.page >= 0;
  }

  /** Places an image below the atlas's density, as high as fits. */
  #reduce(image: AtlasImage) {
    for (const k of FALLBACK) {
      if (this.#allocate(image, this.scale * k)) return;
    }
    image.scale = -1;
    this.#unplaced = true;
    this.stats.failed++;
    if (!this.#warned) {
      console.warn(`The card atlas can't hold "${image.name}" even at ${FALLBACK.at(-1)! * 100}% density`);
      this.#warned = true;
    }
  }

  /**
   * Room was given back: cards drawn below density go back to full density
   * where they now fit, and cards that found no place are tried again as
   * they next show. Once for each time room is given back, not every frame.
   */
  #restore(): boolean {
    let any = false;
    this.#unplaced = false;
    for (const image of this.images) {
      if (image.page < 0 && image.scale < 0) image.scale = 0;
      if (image.page < 0 || image.scale >= this.scale) continue;
      const { page, px, py, pw, ph, scale, dirty } = image;
      this.#release(image);
      if (this.#allocate(image, this.scale)) {
        any = true;
        continue;
      }
      // No room yet: back where it was, its pixels untouched (the place it gave back is free for it).
      if (!this.pages[page].packer.alloc(pw, ph, this.#place)) {
        this.#reduce(image);
        continue;
      }
      this.#setPlace(image, page, this.#place.x, this.#place.y, pw, ph, scale);
      image.dirty = dirty || this.#place.x !== px || this.#place.y !== py;
      this.stats.reduced++;
    }
    // What was given back and taken again above isn't new room.
    this.#roomFreed = false;
    return any;
  }

  #clear() {
    for (const page of this.pages) {
      page.packer.clear();
      page.full = true;
    }
    for (const image of this.images) {
      image.page = -1;
      image.scale = 0;
    }
    this.stats.reduced = 0;
  }

  #allocate(image: AtlasImage, scale: number): boolean {
    const pw = Math.ceil(image.w * scale) + GUTTER * 2;
    const ph = Math.ceil(image.h * scale) + GUTTER * 2;
    const at = this.#place;
    let page = -1;
    for (let i = 0; i < this.pages.length && page < 0; i++) if (this.pages[i].packer.alloc(pw, ph, at)) page = i;
    if (page < 0 && this.pages.length < MAX_PAGES && pw <= this.pageWidth && ph <= this.pageHeight) {
      page = this.pages.length;
      this.pages.push(new AtlasPage(page, this.#make(this.pageWidth, this.pageHeight)));
      this.pages[page].packer.alloc(pw, ph, at);
    }
    if (page < 0) return false;
    this.#setPlace(image, page, at.x, at.y, pw, ph, scale);
    image.dirty = true;
    if (scale < this.scale) {
      this.stats.reduced++;
      this.stats.lowered++;
    }
    return true;
  }

  #setPlace(image: AtlasImage, page: number, x: number, y: number, pw: number, ph: number, scale: number) {
    image.page = page;
    image.scale = scale;
    image.px = x;
    image.py = y;
    image.pw = pw;
    image.ph = ph;
    image.u0 = (x + GUTTER) / this.pageWidth;
    image.v0 = (y + GUTTER) / this.pageHeight;
    image.u1 = (x + GUTTER + image.w * scale) / this.pageWidth;
    image.v1 = (y + GUTTER + image.h * scale) / this.pageHeight;
  }

  #release(image: AtlasImage) {
    if (image.page < 0) return;
    // Its old pixels can stay: nothing samples them, and whatever is given the place clears it as it draws.
    this.pages[image.page].packer.free(image.px, image.py, image.pw);
    if (image.scale < this.scale) this.stats.reduced--;
    image.page = -1;
    image.dirty = true;
    this.#roomFreed = true;
  }

  #recordHits(image: AtlasImage) {
    this.#scratch ??= this.#make(1, 1).getContext("2d");
    const g = this.#scratch;
    if (!g) return;
    g.save();
    image.hits.begin(image.name);
    image.paint(g, image.w, image.h, image.hits);
    g.restore();
    image.dirty = false;
  }
}
