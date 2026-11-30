import type { Rect } from "../layout.ts";

const GAP = 8;

/** An edge lane for an entire reward, including its motion and decoration. */
export class RewardLane {
  readonly #blocked: Rect[] = [];
  #count = 0;
  #left = 0;
  #right = 0;
  #top = 0;
  #bottom = 0;
  #x = 0;
  #y = 0;
  #parked = false;

  begin(left: number, top: number, right: number, bottom: number, flyX: number, flyY: number, flyRadius: number) {
    this.#left = left;
    this.#top = top;
    this.#right = right;
    this.#bottom = bottom;
    this.#count = 0;
    if (Number.isFinite(flyX) && Number.isFinite(flyY)) {
      const d = flyRadius * 2;
      this.block(flyX - flyRadius, flyY - flyRadius, d, d);
    }
  }

  block(x: number, y: number, w: number, h: number) {
    const i = this.#count++;
    const b = this.#blocked[i] ??= { x: 0, y: 0, w: 0, h: 0 };
    b.x = x - GAP;
    b.y = y - GAP;
    b.w = w + 2 * GAP;
    b.h = h + 2 * GAP;
  }

  reset() { this.#parked = false; }

  get x() { return this.#x; }
  get y() { return this.#y; }

  place(w: number, h: number, right: boolean, bottom: boolean) {
    if (this.#right - this.#left < w || this.#bottom - this.#top < h) return false;
    const leftX = this.#left;
    const rightX = this.#right - w;
    if (this.#parked && (this.#x === leftX || this.#x === rightX) && this.#fits(this.#x, this.#y, w, h)) return true;
    const first = this.#along(right ? rightX : leftX, w, h, bottom);
    const second = this.#along(right ? leftX : rightX, w, h, bottom);
    if (!Number.isFinite(first) && !Number.isFinite(second)) return false;
    // Favour the requested edge when both fit at the same height.
    const useFirst = bottom ? first >= second : first <= second;
    this.#x = (useFirst === right) ? rightX : leftX;
    this.#y = useFirst ? first : second;
    this.#parked = true;
    return true;
  }

  #fits(x: number, y: number, w: number, h: number) {
    if (y < this.#top || y + h > this.#bottom) return false;
    for (let i = 0; i < this.#count; i++) {
      const b = this.#blocked[i];
      if (x < b.x + b.w && x + w > b.x && y < b.y + b.h && y > b.y - h) return false;
    }
    return true;
  }

  #along(x: number, w: number, h: number, bottom: boolean) {
    let y = bottom ? this.#bottom - h : this.#top;
    // Each jump clears an obstacle permanently as we walk away from the edge.
    for (let i = 0; i < this.#count; i++) {
      const b = this.#blocked[i];
      if (x >= b.x + b.w || x + w <= b.x || y >= b.y + b.h || y <= b.y - h) continue;
      y = bottom ? b.y - h : b.y + b.h;
      i = -1;
    }
    return y < this.#top || y + h > this.#bottom ? (bottom ? -Infinity : Infinity) : y;
  }
}
