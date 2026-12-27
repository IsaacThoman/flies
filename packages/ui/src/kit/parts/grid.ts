import { Group, Scrim, Target } from "../../cards/quad.ts";
import type { Quad } from "../../cards/quad.ts";
import type { Hit } from "../../hits.ts";
import type { Direction } from "../focus.ts";
import { MOTION, SIZE, SPACE } from "../tokens.ts";
import { KIT_HIT, Widget } from "../widget.ts";
import type { KitPoint, Surface } from "../widget.ts";
import { IconBubble } from "./bubble.ts";

export type GridOptions = {
  count: number;
  columns: number;
  rows: number;
  gap: number;
  cell: (index: number, parent: Group) => Widget;
  /** Extra space between the two halves of a spread. */
  gutter?: number;
  /** Whether the neighbouring page shows along the viewport edge. */
  peek?: boolean;
  /** Places the paging dots this far below the grid, without shortening its rows. */
  dotsBelow?: number;
  /** Remembers the last focused cell on each page independently. */
  rememberFocus?: boolean;
  /** Put the chevrons under the pictures beside the page dots. */
  pagingAtFoot?: boolean;
  /** A short list can use the chevrons without drawing page dots. */
  showDots?: boolean;
  /** A fixed paging target when side gutters already reserve its space. */
  pagingTarget?: number;
};

type Page = { root: Group; content: Group; shield: Target; dot: Scrim };
type Chevron = { bubble: IconBubble; hit: Target };
const SWIPE = 40;
const DOT_MUTED = [0.55, 0.65, 0.73] as const;
const DOT_ACTIVE = [0.24, 0.38, 0.52] as const;

export class Grid extends Widget {
  readonly #cells: Widget[] = [];
  readonly #pages: Page[] = [];
  readonly #viewport = new Group();
  readonly #strip = new Group();
  readonly #dots = new Group();
  readonly #background: Target;
  readonly #previous: Chevron;
  readonly #next: Chevron;
  readonly #options: GridOptions;
  readonly #perPage: number;
  #page = 0;
  #stride = 0;
  #laidOut = false;
  #sliding = false;
  #dragX: number | null = null;
  #dragY = 0;
  #swiped = false;
  #pageDotsEnabled = true;
  onPage: ((page: number) => void) | null = null;

  constructor(surface: Surface, id: string, options: GridOptions, parent: Quad | null = null) {
    const { columns, rows } = options;
    if (!Number.isInteger(columns) || !Number.isInteger(rows) || columns < 1 || rows < 1) {
      throw new RangeError("A grid needs positive integer dimensions");
    }
    super(surface, id, parent, false);
    this.#options = options;
    this.#perPage = options.columns * options.rows;
    this.#viewport.clipChildren = true;
    this.layer.add(this.#viewport, this.root);
    this.#background = this.#gestureTarget(this.#viewport);
    this.layer.add(this.#strip, this.#viewport);
    this.#strip.motion().dx.tune(MOTION.settle.response, MOTION.settle.damping);
    this.layer.add(this.#dots, this.root);
    this.#previous = this.#chevron(-1);
    this.#next = this.#chevron(1);
    this.setCount(options.count);
  }

  /** The caption may use the centre of the pager while it is showing. */
  showPageDots(on: boolean) {
    this.#pageDotsEnabled = on;
    this.#dots.visible = on && this.pages > 1 && this.#options.showDots !== false;
  }

  get perPage() { return this.#perPage; }

  get page() {
    return this.#page;
  }

  get pages() {
    return this.#pages.length;
  }

  get cells(): readonly Widget[] {
    return this.#cells;
  }

  /** Keeps existing widgets when a collection gains or loses entries. */
  setCount(count: number) {
    if (!Number.isInteger(count) || count < 0) throw new RangeError("A grid needs a nonnegative integer count");
    const pages = Math.ceil(count / this.#perPage);
    if (count === this.#cells.length) return;
    const current = this.surface.focus.current;
    const focused = current ? this.#cells.indexOf(current) : -1;
    for (let i = this.#cells.length - 1; i >= count; i--) this.#dropTree(this.#cells[i]);
    this.#cells.length = Math.min(this.#cells.length, count);
    while (this.pages > pages) {
      const page = this.#pages.pop()!;
      this.layer.remove(page.root);
      this.layer.remove(page.dot);
    }
    while (this.pages < pages) {
      const root = this.layer.add(new Group(), this.#strip);
      const content = this.layer.add(new Group(), root);
      const shield = this.#gestureTarget(root);
      const dot = this.layer.add(new Scrim(...DOT_MUTED), this.#dots);
      this.#pages.push({ root, content, shield, dot });
    }
    for (let i = this.#cells.length; i < count; i++) {
      const page = Math.floor(i / this.#perPage);
      const cell = this.#options.cell(i, this.#pages[page].content);
      this.#wire(cell, page);
      this.#cells.push(cell);
    }
    this.#page = Math.max(0, Math.min(this.#page, pages - 1));
    if (this.#laidOut) this.layout(this.root.w, this.root.h);
    else this.#refreshPages();
    if (focused >= count) this.surface.focusOn(this.#nearest(focused % this.#perPage) ?? this.surface.focus.settle());
  }

  /** Scrolls without taking focus away from other groups. */
  turn(delta: number): boolean {
    if (!Number.isInteger(delta)) return false;
    const current = this.surface.focus.current;
    const index = current ? this.#cells.indexOf(current) : -1;
    if (!this.#turnTo(this.#page + delta)) return false;
    if (index >= 0) {
      const last = Math.min(this.#perPage - 1, this.#cells.length - 1 - this.#page * this.#perPage);
      this.surface.focusOn(this.#remembered() ?? this.#nearest(Math.min(index % this.#perPage, last)));
    }
    this.onPage?.(this.#page);
    return true;
  }

  focusIndex(index: number) {
    const cell = this.#cells[index];
    if (!cell) return;
    const turned = this.#turnTo(Math.floor(index / this.#perPage));
    if (cell.focusable) this.surface.focusOn(cell);
    if (turned) this.onPage?.(this.#page);
  }

  beyondFrom(cell: Widget, direction: Direction): Widget | null {
    if (direction !== "left" && direction !== "right") return null;
    const index = this.#cells.indexOf(cell);
    if (index < 0 || Math.floor(index / this.#perPage) !== this.#page) return null;
    const { columns } = this.#options;
    const right = direction === "right";
    const slot = index % this.#perPage;
    if (slot % columns !== (right ? columns - 1 : 0)) return null;
    if (!this.#turnTo(this.#page + (right ? 1 : -1))) return null;
    const row = Math.floor(slot / columns);
    const next = this.#remembered() ?? this.#nearest(row * columns + (right ? 0 : columns - 1));
    this.onPage?.(this.#page);
    return next;
  }

  dispose() {
    this.#dropTree(this);
  }

  override pointDown(hit: Hit) {
    super.pointDown(hit);
    this.#startDrag();
  }

  override pointDrag(_hit: Hit, p: KitPoint) {
    this.#drag(p);
  }

  override pointUp(hit: Hit, p: KitPoint, use: boolean) {
    super.pointUp(hit, p, false);
    if (use && !this.#swiped && hit.index !== 0) this.turn(hit.index);
  }

  override wheel(p: KitPoint) {
    const delta = Math.abs(p.dx) > Math.abs(p.dy) ? p.dx : p.dy;
    return delta !== 0 && this.turn(Math.sign(delta));
  }

  override update() {
    if (!this.#sliding) return;
    if (this.#strip.springs?.dx.settled) {
      this.#sliding = false;
      this.#refreshPages();
    }
  }

  protected override lift() {}

  protected layout(w: number, h: number) {
    this.#laidOut = true;
    const { columns, rows, gap, gutter = 0, peek: showPeek = true, dotsBelow } = this.#options;
    const dotsHeight = this.pages > 1 ? SPACE.xl : 0;
    const bodyHeight = Math.max(1, h - (dotsBelow === undefined ? dotsHeight : 0));
    const peek = showPeek && this.pages > 1 ? Math.min(SPACE.md, w / 18) : 0;
    const inset = Math.min(SPACE.sm, w / 12, bodyHeight / 12);
    const width = Math.max(1, (w - 2 * inset - 2 * peek - (columns - 1) * gap - gutter) / columns);
    const height = Math.max(1, (bodyHeight - 2 * inset - (rows - 1) * gap) / rows);
    this.#stride = w - 2 * peek;
    this.#viewport.place(0, 0, w, bodyHeight);
    this.#background.place(0, 0, w, bodyHeight);
    this.#dots.place(0, bodyHeight + (dotsBelow ?? 0), w, dotsHeight);
    this.showPageDots(this.#pageDotsEnabled);
    for (let p = 0; p < this.pages; p++) {
      const page = this.#pages[p];
      page.root.place(p * this.#stride, 0, this.#stride, bodyHeight);
      page.shield.place(peek, 0, this.#stride - peek, bodyHeight);
      const gap = Math.min(SPACE.lg, (w - SPACE.sm) / this.pages);
      const dotSize = Math.min(SPACE.sm, gap * 0.6);
      const x = (w - (this.pages - 1) * gap - dotSize) / 2 + p * gap;
      page.dot.place(x, (dotsHeight - dotSize) / 2, dotSize, dotSize).radius = dotSize / 2;
    }
    for (let i = 0; i < this.#cells.length; i++) {
      const slot = i % this.#perPage;
      const column = slot % columns;
      const x = inset + peek + column * (width + gap) + (column >= Math.ceil(columns / 2) ? gutter : 0);
      const y = inset + Math.floor(slot / columns) * (height + gap);
      this.#cells[i].place(x, y, width, height);
    }
    const foot = this.#options.pagingAtFoot;
    const d = this.#options.pagingTarget ?? Math.min(SIZE.target, w / 5, bodyHeight / 3);
    const y = foot ? bodyHeight + (dotsBelow ?? 0) + (dotsHeight - d) / 2 : (bodyHeight - d) / 2;
    // Just outside its sides, clear of the cells (a pointer's way to turn the page; the remote turns it at the edge).
    this.#previous.bubble.place(foot ? 0 : -d - SPACE.xs, y, d, d);
    this.#next.bubble.place(foot ? w - d : w + SPACE.xs, y, d, d);
    this.#previous.hit.place(0, 0, d, d);
    this.#next.hit.place(0, 0, d, d);
    this.#strip.dx = this.#strip.motion().dx.snap(-this.#page * this.#stride).value;
    this.#sliding = false;
    this.#refreshPages();
  }

  #chevron(delta: number) {
    const name = delta < 0 ? "previous" : "next";
    const bubble = new IconBubble(this.surface, `${this.id}:${name}`, { icon: delta < 0 ? "chevron-left" : "chevron-right" }, this.root);
    bubble.semantic = { name: delta < 0 ? "Previous page" : "Next page" };
    bubble.onActivate = () => this.turn(delta);
    this.surface.focus.remove(bubble);
    const target = new Target();
    target.owner = this.surface.owner;
    // The bubble shares the grid's gestures and gives its tap a direction.
    const hit = this.layer.add(target, bubble.root).is(KIT_HIT, delta, 0, this.id);
    return { bubble, hit };
  }

  #gestureTarget(parent: Quad) {
    const target = new Target();
    target.owner = this.surface.owner;
    return this.layer.add(target, parent).is(KIT_HIT, 0, 0, this.id);
  }

  #turnTo(page: number) {
    if (page < 0 || page >= this.pages || page === this.#page) return false;
    this.#page = page;
    this.#sliding = true;
    this.#strip.motion().dx.to(-page * this.#stride);
    this.#refreshPages();
    return true;
  }

  #refreshPages() {
    const from = this.#stride && this.#sliding ? Math.floor(-this.#strip.dx / this.#stride) : this.#page;
    const first = Math.min(from, this.#page);
    const last = Math.max(from + (this.#sliding ? 2 : 1), this.#page + 1);
    for (let i = 0; i < this.pages; i++) {
      const page = this.#pages[i];
      page.root.visible = i >= first && i <= last;
      page.shield.visible = i !== this.#page;
      const tint = i === this.#page ? DOT_ACTIVE : DOT_MUTED;
      page.dot.tint(tint[0], tint[1], tint[2]);
      page.dot.opacity = i === this.#page ? 1 : 0.65;
    }
    this.#previous.bubble.root.visible = this.#page > 0;
    this.#next.bubble.root.visible = this.#page + 1 < this.pages;
    if (this.pages > 1) {
      const position = `Page ${this.#page + 1} of ${this.pages}`;
      this.#previous.bubble.semantic!.description = position;
      this.#next.bubble.semantic!.description = position;
    }
  }

  #nearest(slot: number): Widget | null {
    const start = this.#page * this.#perPage;
    const end = Math.min(start + this.#perPage, this.#cells.length);
    const columns = this.#options.columns;
    const row = Math.floor(slot / columns);
    const column = slot % columns;
    let nearest: Widget | null = null;
    let distance = Infinity;
    for (let i = start; i < end; i++) {
      const cell = this.#cells[i];
      if (!cell.focusable) continue;
      const local = i - start;
      const d = columns * Math.abs(Math.floor(local / columns) - row) + Math.abs(local % columns - column);
      if (d >= distance) continue;
      distance = d;
      nearest = cell;
    }
    return nearest;
  }

  #remembered() {
    if (!this.#options.rememberFocus) return undefined;
    const widget = this.surface.focus.remembered(`${this.id}:${this.#page}`);
    return widget?.focusable ? widget : undefined;
  }

  #wire(cell: Widget, page: number) {
    cell.group = this.#options.rememberFocus ? `${this.id}:${page}` : this.id;
    const visible = cell.semanticVisible;
    cell.semanticVisible = () => page === this.#page && visible?.() !== false;
    const prototype: object = Object.getPrototypeOf(cell);
    Object.defineProperty(cell, "focusable", {
      get: () => page === this.#page && Reflect.get(prototype, "focusable", cell) === true,
    });
    // Factories supply ordinary widgets. Keep their own controls and attach paging at the edges.
    const beyond = cell.beyond.bind(cell);
    const arrow = cell.arrow.bind(cell);
    cell.beyond = (direction) => this.beyondFrom(cell, direction) ?? beyond(direction);
    cell.arrow = (direction, repeat) => {
      if (arrow(direction, repeat)) return true;
      // A horizontal page edge must win over a diagonal candidate from another group.
      const next = this.beyondFrom(cell, direction);
      if (!next) return false;
      this.surface.focusOn(next);
      return true;
    };
    const down = cell.pointDown.bind(cell);
    const drag = cell.pointDrag.bind(cell);
    const up = cell.pointUp.bind(cell);
    const wheel = cell.wheel.bind(cell);
    cell.pointDown = (hit) => {
      this.#startDrag();
      down(hit);
    };
    cell.pointDrag = (hit, p) => {
      if (!this.#drag(p)) drag(hit, p);
    };
    cell.pointUp = (hit, p, use) => up(hit, p, use && !this.#swiped);
    cell.wheel = (p) => wheel(p) || this.wheel(p);
  }

  #startDrag() {
    this.#dragX = null;
    this.#swiped = false;
  }

  #drag(p: KitPoint) {
    if (this.#swiped) return true;
    if (this.#dragX === null) {
      this.#dragX = p.x - p.dx;
      this.#dragY = p.y - p.dy;
    }
    const dx = p.x - this.#dragX;
    if (Math.abs(dx) < SWIPE || Math.abs(dx) <= Math.abs(p.y - this.#dragY)) return false;
    this.#swiped = this.turn(dx < 0 ? 1 : -1);
    return this.#swiped;
  }

  #dropTree(widget: Widget) {
    // A factory can return a composite whose nested widgets also register with the surface.
    for (const child of this.surface.widgets.values()) {
      if (child === widget) continue;
      for (let parent = child.root.parent; parent; parent = parent.parent) {
        if (parent !== widget.root) continue;
        this.surface.drop(child);
        break;
      }
    }
    this.surface.drop(widget);
  }
}
