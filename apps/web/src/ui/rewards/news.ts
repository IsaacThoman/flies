// The notebook's stack of new pages, in Play: where prints fly to, and what
// was seen while no print could show (docs/design.md, "Rewards"). A small
// glass pill at the top corner, the notebook's icon and how many pages are new
// since the notebook was last opened. It comes when something lands in it and
// goes again a few seconds later: on Home, the Notebook's tile glows instead.

import { Glass, Group, MOTION, Scrim, TYPE, write } from "@fly/ui";
import type { Card, Kit } from "@fly/ui";

export const NEWS_W = 78;
export const NEWS_H = 44;
const ICON = 30;
/** Seconds it stays after the last thing landed in it. */
const STAYS = 6;

export class NewsStack {
  readonly root = new Group();
  readonly #glass = new Glass();
  readonly #count: Card;
  readonly #halo = new Scrim(0.55, 0.92, 1, 0);
  #text = "";
  #shown = 0;
  #for = 0;

  constructor(kit: Kit) {
    const layer = kit.layer;
    this.root.visible = false;
    layer.add(this.root);
    layer.add(this.#halo, this.root).place(-8, -8, NEWS_W + 16, NEWS_H + 16);
    this.#halo.radius = NEWS_H / 2 + 8;
    this.#halo.feather = 10;
    this.#halo.motion().opacity.tune(0.9, 1);
    layer.add(this.#glass, this.root).place(0, 0, NEWS_W, NEWS_H);
    this.#glass.radius = NEWS_H / 2;
    this.#glass.shadow = 0.7;
    layer.sprite(kit.icon("home-notebook"), this.root).place(8, (NEWS_H - ICON) / 2, ICON, ICON);
    this.#count = layer.card("notebook-reward:news", 32, NEWS_H, (g, w, h) => write(g, this.#text, w / 2, h / 2 + 1, { size: TYPE.label, align: "center" }), this.root)
      .place(NEWS_W - 40, 0, 32, NEWS_H);
    this.#count.hittable = false;
    this.root.motion().opacity.tune(MOTION.fade);
    this.root.motion().scale.tune(MOTION.land.response, MOTION.land.damping);
    this.root.originX = this.root.originY = 0.5;
  }

  /** Its middle, where prints fly to. */
  get x() { return this.root.x + NEWS_W / 2; }
  get y() { return this.root.y + NEWS_H / 2; }

  place(x: number, y: number) {
    this.root.place(x, y, NEWS_W, NEWS_H);
  }

  /** Something landed in it: it springs, glows, and shows the count. */
  bump(count: number) {
    this.#set(count);
    this.#for = STAYS;
    this.root.visible = true;
    this.root.motion().opacity.to(1);
    this.root.motion().scale.snap(1.3).to(1);
    this.#halo.motion().opacity.snap(0.85).to(0);
  }

  /** Comes in (empty-handed) to be flown to. */
  ready(count: number) {
    if (this.#for <= 0) this.#set(count);
    this.#for = Math.max(this.#for, 1.2);
    this.root.visible = true;
    this.root.motion().opacity.to(1);
  }

  /** The count changed while it shows (a quiet page), or the notebook was opened. */
  count(count: number) {
    if (count === 0) this.#for = 0;
    else if (this.root.visible) this.#set(count);
  }

  /** `shown`: Play is showing, nothing over it. */
  update(dt: number, shown: boolean) {
    if (!this.root.visible) return;
    this.#for = shown ? this.#for - dt : 0;
    if (this.#for <= 0) {
      this.root.motion().opacity.to(0);
      if (this.root.opacity <= 0.01) this.root.visible = false;
    }
  }

  #set(count: number) {
    if (count === this.#shown) return;
    this.#shown = count;
    this.#text = count > 99 ? "99+" : String(count);
    this.#count.invalidate();
  }
}
