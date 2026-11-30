// Find the largest useful window between the shell's panels. The bounds
// are in design units, the same coordinates used to lay out the cards.
export type Bounds = Readonly<{ x: number; y: number; w: number; h: number }>;

const GUTTER = 10;

export class Framing {
  readonly window = { x: 0, y: 0, w: 0, h: 0 };
  readonly #panels: { x: number; y: number; w: number; h: number }[] = [];
  readonly #sweep: number[] = [];
  #count = 0;
  #lastCount = 0;
  #left = 0;
  #right = 0;
  #top = 0;
  #bottom = 0;
  #changed = false;

  begin(width: number, height: number, safe: Readonly<{ left: number; right: number; top: number; bottom: number }>) {
    const right = width - safe.right;
    const bottom = height - safe.bottom;
    this.#changed = this.#left !== safe.left || this.#right !== right || this.#top !== safe.top || this.#bottom !== bottom;
    this.#left = safe.left;
    this.#right = right;
    this.#top = safe.top;
    this.#bottom = bottom;
    this.#count = 0;
  }

  cover(bounds: Bounds | null | undefined) {
    if (bounds) this.coverRect(bounds.x, bounds.y, bounds.w, bounds.h);
  }

  coverRect(left: number, top: number, width: number, height: number) {
    if (width <= 0 || height <= 0) return;
    const x = Math.max(this.#left, left - GUTTER);
    const y = Math.max(this.#top, top - GUTTER);
    const w = Math.min(this.#right, left + width + GUTTER) - x;
    const h = Math.min(this.#bottom, top + height + GUTTER) - y;
    if (w <= 0 || h <= 0) return;
    const i = this.#count++;
    const previous = this.#panels[i];
    if (previous?.x === x && previous.y === y && previous.w === w && previous.h === h) return;
    if (previous) {
      previous.x = x;
      previous.y = y;
      previous.w = w;
      previous.h = h;
    } else this.#panels[i] = { x, y, w, h };
    this.#changed = true;
  }

  finish() {
    if (this.#changed || this.#lastCount !== this.#count) this.#findWindow();
    this.#lastCount = this.#count;
    return this.#count > 0 && this.window.w > 0 && this.window.h > 0;
  }

  #findWindow() {
    const { window } = this;
    window.w = window.h = 0;
    if (!this.#count) return;
    const panels = this.#panels;
    const sweep = this.#sweep;
    const count = this.#count;
    for (let i = 0; i < count; i++) {
      let j = i;
      while (j > 0 && panels[sweep[j - 1]].y > panels[i].y) {
        sweep[j] = sweep[j - 1];
        j--;
      }
      sweep[j] = i;
    }
    let best = 0;
    // Every maximal free rectangle ends at the screen edge or at a panel.
    // For each possible horizontal span, sweep the panels to find its gaps.
    for (let a = -1; a < count; a++) for (let b = -1; b < count; b++) {
      const left = a < 0 ? this.#left : panels[a].x + panels[a].w;
      const right = b < 0 ? this.#right : panels[b].x;
      const w = right - left;
      if (w <= 0) continue;
      let y = this.#top;
      for (let i = 0; i <= count; i++) {
        const p = i < count ? panels[sweep[i]] : undefined;
        if (p && (p.x >= right || p.x + p.w <= left)) continue;
        const h = (p?.y ?? this.#bottom) - y;
        // A belt along an edge can have plenty of area and still be too thin for the fly.
        const score = Math.min(w, h) * Math.sqrt(w * Math.max(0, h));
        if (score > best) {
          best = score;
          window.x = left;
          window.y = y;
          window.w = w;
          window.h = h;
        }
        if (p) y = Math.max(y, p.y + p.h);
      }
    }
  }
}
