// Where on an atlas page each card's pixels go: shelves across the page, each
// as tall as the first thing put on it (rounded up, so similar heights share),
// filled left to right. A freed place is kept on its shelf for the next thing
// that fits, and neighbouring free places join. A shelf left empty joins the
// empty shelves beside it, and an empty shelf taller than what comes next is
// split, so rows freed by a closed screen take cards of any height again.
// Without that, cards that come and go (a menu opened and closed all evening)
// would use the page up.

const ROUND = 8;

type Gap = { x: number; w: number };
type Shelf = { y: number; h: number; end: number; gaps: Gap[]; used: number };

export type Place = { x: number; y: number };

export class ShelfPacker {
  readonly width: number;
  readonly height: number;
  /** Top to bottom. */
  #shelves: Shelf[] = [];
  #top = 0;

  constructor(width: number, height: number) {
    this.width = width;
    this.height = height;
  }

  /** Room for `w` × `h` pixels, or null if the page has none. */
  alloc(w: number, h: number, out: Place = { x: 0, y: 0 }): Place | null {
    w = Math.ceil(w);
    h = Math.ceil(h);
    if (w <= 0 || h <= 0 || w > this.width || h > this.height) return null;
    const rows = Math.ceil(h / ROUND) * ROUND;
    let best: Shelf | null = null;
    let empty: Shelf | null = null;
    for (const s of this.#shelves) {
      if (s.h < h) continue;
      if (s.used === 0) {
        if (!empty || s.h < empty.h) empty = s;
        continue;
      }
      // A shelf in use takes only what wastes under half of it.
      if (s.h > rows * 1.5 + ROUND) continue;
      if (this.#fits(s, w) && (!best || s.h < best.h)) best = s;
    }
    if (best) return this.#take(best, w, out);
    if (empty) {
      if (empty.h - rows >= ROUND) {
        const i = this.#shelves.indexOf(empty);
        this.#shelves.splice(i + 1, 0, { y: empty.y + rows, h: empty.h - rows, end: 0, gaps: [], used: 0 });
        empty.h = rows;
      }
      return this.#take(empty, w, out);
    }
    const sh = Math.min(rows, this.height - this.#top);
    if (sh < h) return null;
    const shelf: Shelf = { y: this.#top, h: sh, end: 0, gaps: [], used: 0 };
    this.#shelves.push(shelf);
    this.#top += sh;
    return this.#take(shelf, w, out);
  }

  /** Gives back what `alloc` gave for `w` × `h` at `x`, `y`. */
  free(x: number, y: number, w: number) {
    w = Math.ceil(w);
    const i = this.#shelves.findIndex((s) => s.y === y);
    if (i < 0) return;
    const s = this.#shelves[i];
    s.used--;
    if (x + w === s.end) s.end = x;
    else s.gaps.push({ x, w });
    // Join neighbours, and give the shelf's end back what touches it.
    s.gaps.sort((a, b) => a.x - b.x);
    for (let k = s.gaps.length - 1; k > 0; k--) {
      const a = s.gaps[k - 1];
      const b = s.gaps[k];
      if (a.x + a.w === b.x) {
        a.w += b.w;
        s.gaps.splice(k, 1);
      }
    }
    const last = s.gaps[s.gaps.length - 1];
    if (last && last.x + last.w === s.end) {
      s.end = last.x;
      s.gaps.pop();
    }
    if (s.used > 0) return;
    s.gaps.length = 0;
    s.end = 0;
    const next = this.#shelves[i + 1];
    if (next?.used === 0) {
      s.h += next.h;
      this.#shelves.splice(i + 1, 1);
    }
    const before = this.#shelves[i - 1];
    if (before?.used === 0) {
      before.h += s.h;
      this.#shelves.splice(i, 1);
    }
    // An empty last shelf gives its rows back to the page.
    const tail = this.#shelves.at(-1);
    if (tail?.used === 0) {
      this.#shelves.pop();
      this.#top = tail.y;
    }
  }

  /** Forgets everything on the page. */
  clear() {
    this.#shelves.length = 0;
    this.#top = 0;
  }

  /** How much of the page's height the shelves have taken, 0 to 1. */
  get filled() {
    return this.#top / this.height;
  }

  #fits(s: Shelf, w: number) {
    if (s.end + w <= this.width) return true;
    for (const g of s.gaps) if (g.w >= w) return true;
    return false;
  }

  #take(s: Shelf, w: number, out: Place): Place {
    s.used++;
    out.y = s.y;
    for (let k = 0; k < s.gaps.length; k++) {
      const g = s.gaps[k];
      if (g.w < w) continue;
      out.x = g.x;
      g.x += w;
      g.w -= w;
      if (g.w === 0) s.gaps.splice(k, 1);
      return out;
    }
    out.x = s.end;
    s.end += w;
    return out;
  }
}
