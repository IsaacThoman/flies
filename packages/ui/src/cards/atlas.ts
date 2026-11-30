// The pages the cards are drawn on. A page is one shared 2D canvas, uploaded
// as one texture; each card (and each icon) owns a rectangle of it and is
// drawn there, with the kit's usual drawing, only when its content changes.
// What was drawn is noted as dirty rectangles, so only those pixels are
// uploaded: on the Apple TV an upload costs by the byte, and a whole 720p
// canvas a frame costs it a quarter of its frame rate.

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
  /** Where it is: page (-1 when it has none yet, or there was no room), pixels. */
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
  /** Times drawn, for tests and the gallery's readout. */
  draws = 0;

  constructor(name: string, w: number, h: number, paint: Paint) {
    this.name = name;
    this.w = w;
    this.h = h;
    this.paint = paint;
  }
}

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
  #make: MakeCanvas;
  #warned = false;
  #needsPack = false;
  readonly #place = { x: 0, y: 0 };

  constructor(make: MakeCanvas, pageWidth = 2048, pageHeight = 1024) {
    this.#make = make;
    this.pageWidth = pageWidth;
    this.pageHeight = pageHeight;
  }

  /** Puts an image on a page, to be drawn at the next `draw`. */
  add(image: AtlasImage) {
    this.images.push(image);
    this.#allocate(image);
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
    this.#release(image);
    image.w = w;
    image.h = h;
    this.#allocate(image);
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
    for (const p of this.pages) {
      p.packer.clear();
      p.full = true;
    }
    for (const image of this.images) {
      image.page = -1;
      this.#allocate(image);
    }
  }

  /** Draws every image marked dirty. Returns how many were. */
  draw(): number {
    if (this.#needsPack) {
      this.#needsPack = false;
      if (this.images.some((image) => image.page < 0)) this.#repack();
    }
    let n = 0;
    for (const image of this.images) {
      if (!image.dirty || image.page < 0) continue;
      const page = this.pages[image.page];
      const g = page.g;
      const s = this.scale;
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

  #repack() {
    // A row left by a large sheet can trap shorter cards through several
    // layouts. Pack taller cards first when a new allocation no longer fits.
    for (const page of this.pages) {
      page.packer.clear();
      page.full = true;
    }
    const ordered = [...this.images].sort((a, b) => b.h - a.h || b.w - a.w);
    for (const image of ordered) this.#allocate(image);
    this.#needsPack = false;
    const missing = ordered.find((image) => image.page < 0);
    if (missing && !this.#warned) {
      console.warn(`The card atlas is full: "${missing.name}" isn't shown`);
      this.#warned = true;
    }
  }

  #allocate(image: AtlasImage) {
    image.dirty = true;
    const pw = Math.ceil(image.w * this.scale) + GUTTER * 2;
    const ph = Math.ceil(image.h * this.scale) + GUTTER * 2;
    const at = this.#place;
    let page = -1;
    for (let i = 0; i < this.pages.length && page < 0; i++) if (this.pages[i].packer.alloc(pw, ph, at)) page = i;
    if (page < 0 && this.pages.length < MAX_PAGES && pw <= this.pageWidth && ph <= this.pageHeight) {
      page = this.pages.length;
      this.pages.push(new AtlasPage(page, this.#make(this.pageWidth, this.pageHeight)));
      this.pages[page].packer.alloc(pw, ph, at);
    }
    if (page < 0) {
      image.page = -1;
      this.#needsPack = true;
      return;
    }
    image.page = page;
    image.px = at.x;
    image.py = at.y;
    image.pw = pw;
    image.ph = ph;
    image.u0 = (at.x + GUTTER) / this.pageWidth;
    image.v0 = (at.y + GUTTER) / this.pageHeight;
    image.u1 = (at.x + GUTTER + image.w * this.scale) / this.pageWidth;
    image.v1 = (at.y + GUTTER + image.h * this.scale) / this.pageHeight;
  }

  #release(image: AtlasImage) {
    if (image.page < 0) return;
    // Its old pixels can stay: nothing samples them, and whatever is given the place clears it as it draws.
    this.pages[image.page].packer.free(image.px, image.py, image.pw);
    image.page = -1;
  }
}
