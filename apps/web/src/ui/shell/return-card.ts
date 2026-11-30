import { Glass, Group, RADIUS, SPACE, TYPE, drawIcon, slideIn, slideOut, write } from "@fly/ui";
import type { Card, IconId, Kit, Quad } from "@fly/ui";
import type { AwayRecap } from "../../fly-record.ts";
import type { NotebookEntry } from "../../notebook/catalog.ts";
import type { HudLayout } from "../layout.ts";
import { entryIcon } from "../screens/notebook-model.ts";
import { STRINGS } from "../strings.ts";

const HOLD = 8;

type Line = { icon: IconId; text: string };

export class ReturnCard {
  readonly root = new Group();
  readonly #glass = new Glass();
  readonly #card: Card;
  readonly #kit: Kit;
  #elapsed = 0;
  #lines: Line[] = [];
  #today: readonly NotebookEntry[] = [];
  #duration = "";
  #layout: HudLayout | null = null;
  #width = 0;

  constructor(kit: Kit, parent: Quad) {
    this.#kit = kit;
    const { layer } = kit;
    layer.add(this.root, parent);
    layer.add(this.#glass, this.root);
    this.#glass.radius = RADIUS.panel;
    this.#glass.shadow = 0.65;
    this.#card = layer.card("play:return", 1, 1, (g, w) => {
      const line = ({ icon, text }: Line, y: number, size: number = TYPE.caption) => {
        g.save();
        g.translate(SPACE.md, y - 12);
        drawIcon(g, icon, 24);
        g.restore();
        write(g, text, SPACE.md + 32, y, { size, width: w - 2 * SPACE.md - 32 });
      };
      line({ icon: "clock-away", text: `Back after ${this.#duration}` }, 24, TYPE.emphasis);
      this.#lines.forEach((item, i) => line(item, 57 + i * 30));
      if (this.#today.length) {
        const y = 57 + this.#lines.length * 30 + 1;
        write(g, "Today’s three", SPACE.md, y, { size: TYPE.caption, ink: "soft" });
        this.#today.forEach((entry, i) => line({ icon: entryIcon(entry), text: entry.name }, y + 27 + i * 27));
      }
    }, this.root);
    this.#card.hittable = false;
    this.root.visible = false;
  }

  get announcement() {
    if (!this.root.visible) return "";
    const today = this.#today.length ? ` Today’s three. ${this.#today.map(({ name }) => name).join(", ")}.` : "";
    return `Back after ${this.#duration}. ${this.#lines.map(({ text }) => text).join(". ")}.${today}`;
  }

  show(recap: AwayRecap, today: readonly NotebookEntry[]) {
    this.#duration = STRINGS.away(recap.seconds * 1000);
    const lines: Line[] = [];
    if (recap.hungerRose) lines.push({ icon: "need-hungry", text: "Got hungrier" });
    if (recap.thirstRose) lines.push({ icon: "need-thirsty", text: "Got thirstier" });
    if (recap.sleepChange !== null) {
      lines.push({ icon: recap.sleepChange < 0 ? "need-awake" : "need-sleepy", text: recap.sleepChange < 0 ? "Less sleepy" : recap.sleepChange > 0 ? "Sleepier" : "Sleep need held steady" });
      const sleep = recap.slept >= 60 ? STRINGS.away(recap.slept * 1000) : "<1 min";
      lines.push({ icon: "act-sleeping", text: recap.slept > 0 ? `Clock sleep · ${sleep}${recap.seconds > 172800 ? " in last 2 days" : ""}` : "No sleep on its clock" });
    }
    if (!lines.length) lines.push({ icon: "home-fly", text: "Needs held steady" });
    this.#lines = lines;
    this.#today = today;
    this.#card.invalidate();
    this.#place();
    this.#kit.layer.raise(this.root);
    this.#elapsed = 0;
    this.root.visible = true;
    slideIn(this.root, 0, -SPACE.md);
  }

  layout(layout: HudLayout, width: number) {
    this.#layout = layout;
    this.#width = width;
    this.#place();
  }

  update(dt: number, showing: boolean) {
    if (!this.root.visible || !showing) return;
    const previous = this.#elapsed;
    this.#elapsed += dt;
    if (this.#elapsed >= HOLD + 0.3) this.root.visible = false;
    else if (previous < HOLD && this.#elapsed >= HOLD) slideOut(this.root, 0, -SPACE.md, 0.3);
  }

  #place() {
    const layout = this.#layout;
    if (!layout) return;
    const w = Math.max(1, Math.min(314, this.#width - 2 * SPACE.md));
    const h = 44 + this.#lines.length * 30 + (this.#today.length ? 26 + this.#today.length * 27 : 5);
    this.root.place(layout.cx - w / 2, layout.badge.y + layout.badge.h + SPACE.sm, w, h);
    this.#glass.place(0, 0, w, h);
    this.#kit.layer.resizeCard(this.#card, w, h);
    this.#card.place(0, 0, w, h);
  }
}
