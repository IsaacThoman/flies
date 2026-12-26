// Spatial focus: the remote's arrows, a pad's d-pad and the keyboard's arrow
// keys move focus to whatever is next in that direction on the screen, by
// where things are laid out, not by a list's order, and not by where they are
// mid-animation: a press as a screen opens lands where the player sees it going. Nothing is laid out
// twice and a screen of tabs, a grid and a button row needs no wiring.
//
// Of the things beyond the focused one in that direction, those overlapping
// it across the move (its "beam": the same row for Left and Right, the same
// column for Up and Down) come first, nearest first; otherwise the nearest
// by gap, with sideways distance weighed double. A group remembers its last
// focused member, so moving back into a grid lands where you left it. At an
// edge the map can wrap round to the far end of the same row or column.

export type Direction = "up" | "down" | "left" | "right";
export type Box = { x: number; y: number; w: number; h: number };

export interface Focusable {
  readonly id: string;
  /** It can take focus now: enabled and on screen. */
  readonly focusable: boolean;
  /** Members of a group are entered at the one last focused. */
  readonly group: string;
  /** Settled bounds in design units. Navigation ignores the cosmetic lift of focus. */
  bounds(out: Box, navigation?: boolean): Box;
}

/** Which edges wrap round: none, Left/Right along a row, Up/Down along a column, or both. */
export type Wrap = "none" | "row" | "column" | "both";

const EPSILON = 0.5;

export class FocusMap<F extends Focusable = Focusable> {
  readonly items: F[] = [];
  wrap: Wrap;
  #current: F | null = null;
  readonly #memory = new Map<string, F>();
  readonly #from: Box = { x: 0, y: 0, w: 0, h: 0 };
  readonly #to: Box = { x: 0, y: 0, w: 0, h: 0 };

  constructor(wrap: Wrap = "none") {
    this.wrap = wrap;
  }

  get current(): F | null {
    return this.#current;
  }

  remembered(group: string) { return this.#memory.get(group); }

  add(item: F) {
    if (!this.items.includes(item)) this.items.push(item);
    return item;
  }

  remove(item: F) {
    const i = this.items.indexOf(item);
    if (i >= 0) this.items.splice(i, 1);
    if (this.#memory.get(item.group) === item) this.#memory.delete(item.group);
    if (this.#current === item) this.#current = null;
  }

  clear() {
    this.items.length = 0;
    this.#memory.clear();
    this.#current = null;
  }

  /** Focuses `item` (or the one with that id); null takes focus away. */
  focus(item: F | string | null): F | null {
    const f = typeof item === "string" ? (this.items.find((i) => i.id === item) ?? null) : item;
    this.#current = f;
    if (f) this.#memory.set(f.group, f);
    return f;
  }

  /**
   * Makes sure something sensible has focus: the current item if it still
   * can, else the one with `preferred`'s id, else the group's remembered
   * member, else the top-left focusable item.
   */
  settle(preferred?: string): F | null {
    if (this.#current?.focusable && this.items.includes(this.#current)) return this.#current;
    const wanted = preferred ? this.items.find((i) => i.id === preferred && i.focusable) : undefined;
    if (wanted) return this.focus(wanted);
    const group = this.#current?.group;
    const remembered = group !== undefined ? this.#memory.get(group) : undefined;
    if (remembered?.focusable && this.items.includes(remembered)) return this.focus(remembered);
    return this.focus(this.#first());
  }

  /** Moves focus one step. Returns what has it now, or null when nothing lies that way (it stays put). */
  move(direction: Direction): F | null {
    const from = this.#current;
    if (!from || !from.focusable) return this.settle();
    const a = from.bounds(this.#from, true);
    let best: F | null = null;
    let bestScore = Infinity;
    let bestInBeam = false;
    for (const item of this.items) {
      if (item === from || !item.focusable) continue;
      const b = item.bounds(this.#to, true);
      const gap = ahead(a, b, direction);
      if (gap < 0) continue;
      const side = across(a, b, direction);
      const inBeam = side < 0;
      // In the beam, nearest along the way, then nearest centres across; otherwise gap with sideways weighed double.
      const score = inBeam ? gap * 1000 + centreOffset(a, b, direction) : gap + 2 * side;
      if ((inBeam && !bestInBeam) || (inBeam === bestInBeam && score < bestScore)) {
        best = item;
        bestScore = score;
        bestInBeam = inBeam;
      }
    }
    if (!best && this.#wraps(direction)) best = this.#wrapped(a, from, direction);
    if (!best) return null;
    // Into another group: where it was left, if that is still there.
    if (best.group !== from.group) {
      const remembered = this.#memory.get(best.group);
      if (remembered && remembered !== from && remembered.focusable && this.items.includes(remembered)) best = remembered;
    }
    return this.focus(best);
  }

  #wraps(direction: Direction) {
    const w = this.wrap;
    if (w === "both") return true;
    return w === (direction === "left" || direction === "right" ? "row" : "column");
  }

  /** At an edge: the farthest item the other way in the same row or column. */
  #wrapped(a: Box, from: F, direction: Direction): F | null {
    let best: F | null = null;
    let far = -Infinity;
    for (const item of this.items) {
      if (item === from || !item.focusable) continue;
      const b = item.bounds(this.#to, true);
      if (across(a, b, direction) >= 0) continue;
      const reach = -ahead(a, b, direction);
      if (reach > far) {
        far = reach;
        best = item;
      }
    }
    return best;
  }

  #first(): F | null {
    let best: F | null = null;
    let score = Infinity;
    for (const item of this.items) {
      if (!item.focusable) continue;
      const b = item.bounds(this.#to, true);
      const s = b.y * 4 + b.x;
      if (s < score) {
        score = s;
        best = item;
      }
    }
    return best;
  }
}

/** How far `b` lies beyond `a` in `direction`, edge to edge (0 when touching), or negative when it isn't that way. */
function ahead(a: Box, b: Box, direction: Direction): number {
  const ac = direction === "left" || direction === "right" ? a.x + a.w / 2 : a.y + a.h / 2;
  const bc = direction === "left" || direction === "right" ? b.x + b.w / 2 : b.y + b.h / 2;
  switch (direction) {
    case "right":
      return bc > ac + EPSILON && b.x + b.w > a.x + a.w - EPSILON ? Math.max(0, b.x - (a.x + a.w)) : -1 - Math.max(0, a.x - (b.x + b.w));
    case "left":
      return bc < ac - EPSILON && b.x < a.x + EPSILON ? Math.max(0, a.x - (b.x + b.w)) : -1 - Math.max(0, b.x - (a.x + a.w));
    case "down":
      return bc > ac + EPSILON && b.y + b.h > a.y + a.h - EPSILON ? Math.max(0, b.y - (a.y + a.h)) : -1 - Math.max(0, a.y - (b.y + b.h));
    case "up":
      return bc < ac - EPSILON && b.y < a.y + EPSILON ? Math.max(0, a.y - (b.y + b.h)) : -1 - Math.max(0, b.y - (a.y + a.h));
  }
}

/** The gap between `a` and `b` across the move (negative: they overlap there, by that much). */
function across(a: Box, b: Box, direction: Direction): number {
  if (direction === "left" || direction === "right") return Math.max(a.y, b.y) - Math.min(a.y + a.h, b.y + b.h);
  return Math.max(a.x, b.x) - Math.min(a.x + a.w, b.x + b.w);
}

function centreOffset(a: Box, b: Box, direction: Direction): number {
  if (direction === "left" || direction === "right") return Math.abs(a.y + a.h / 2 - (b.y + b.h / 2));
  return Math.abs(a.x + a.w / 2 - (b.x + b.w / 2));
}
