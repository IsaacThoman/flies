import { Glass, KIT_HIT, RADIUS, SIZE, Target, TYPE, Widget, lines, measure, paragraph, write } from "@fly/ui";
import type { Card, Group, Surface } from "@fly/ui";
import { drawSealCount, drawSealedEnvelope, sealCount, sealDescription, sealMomentIcon, sealProgress, waxSeal } from "../seals.ts";
import type { roadRows } from "./notebook-model.ts";

export type RoadItem = ReturnType<typeof roadRows>[number];

export const ROAD_STEP = SIZE.target;

export class RoadRow extends Widget {
  readonly #glass: Glass;
  readonly #face: Card;
  readonly #target: Target;
  #item?: RoadItem;

  constructor(surface: Surface, parent: Group, index: number) {
    super(surface, `next:${index}`, parent);
    this.#glass = this.layer.add(new Glass(), this.root);
    this.#glass.radius = this.ringRadius = RADIUS.control;
    this.ringInset = 4;
    this.#glass.shadow = 0.32;
    this.restyle();
    this.#face = this.card("paper", 1, 1, (g, w, h) => {
      if (!this.#item) return;
      const { icon, name, seal } = this.#item;
      const y = h / 2;
      const routeWidth = Math.ceil(measure(g, sealCount(seal), TYPE.min)) + 22;
      const routeX = w - routeWidth / 2 - 7;
      const momentX = w - routeWidth - 24;
      const nameWidth = Math.max(1, momentX - 69);
      const fitsBesideSeal = lines(g, name, nameWidth, TYPE.min, 2).join(" ") === name;
      drawSealedEnvelope(g, icon, 6, y - 12, 38, 24);
      if (fitsBesideSeal) {
        paragraph(g, name, 51, y, nameWidth, { size: TYPE.min, lines: 2, leading: 1.04 });
        waxSeal(g, sealMomentIcon(seal), momentX, y, 25);
        drawSealCount(g, seal, routeX, y);
      } else {
        write(g, name, 51, y - 8, { size: TYPE.min, width: w - 58 });
        waxSeal(g, sealMomentIcon(seal), 59, y + 9, 15);
        drawSealCount(g, seal, 71 + routeWidth / 2, y + 9);
      }
      g.fillStyle = "rgba(64, 97, 105, 0.18)";
      g.fillRect(7, h - 1, w - 14, 1);
    });
    this.#face.hittable = false;
    this.#target = this.layer.add(new Target(), this.root).is(KIT_HIT, 0, 0, this.id);
    this.#target.owner = surface.owner;
    this.root.visible = false;
  }

  set item(item: RoadItem | undefined) {
    const previous = this.#item;
    this.#item = item;
    if (previous?.seal.id !== item?.seal.id || previous?.seal.have !== item?.seal.have ||
        previous?.seal.moment !== item?.seal.moment) this.#face.invalidate();
  }

  get item() { return this.#item; }

  protected override describeContents() {
    const item = this.#item;
    return item ? { name: item.name, value: sealProgress(item.seal), description: sealDescription(item.seal) } : { name: "" };
  }

  protected override restyle() {
    this.#glass.visible = this.hovered || this.focused;
  }

  // Close-set paper rows leave no room for a focus lift over their neighbours.
  protected override lift() {}

  protected layout(w: number, h: number) {
    this.#glass.place(0, 0, w, h);
    this.#target.place(0, 0, w, h);
    this.resize(this.#face, w, h);
    this.#face.place(0, 0, w, h);
  }
}
