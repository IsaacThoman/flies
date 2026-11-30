import { COLOR, Glass, Group, RADIUS, SPACE, TYPE, drawIcon, paragraph, slideIn, slideOut, write } from "@fly/ui";
import type { Card, IconId, Kit, Quad } from "@fly/ui";
import type { AwayRecap } from "../../fly-record.ts";
import type { NotebookEntry } from "../../notebook/catalog.ts";
import type { HudLayout } from "../layout.ts";
import { entryIcon } from "../screens/notebook-model.ts";
import { STRINGS } from "../strings.ts";

const HOLD = 8;
const STRIP_HOLD = 2.4;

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
  #compact = false;
  #strip = false;
  #strips: Line[][] = [];
  #stripIndex = 0;

  constructor(kit: Kit, parent: Quad) {
    this.#kit = kit;
    const { layer } = kit;
    layer.add(this.root, parent);
    layer.add(this.#glass, this.root);
    this.#glass.radius = RADIUS.panel;
    this.#glass.shadow = 0.65;
    this.#card = layer.card("play:return", 1, 1, (g, w) => {
      const paint = (icon: IconId, x: number, y: number) => {
        g.save();
        g.translate(x, y);
        drawIcon(g, icon, 24);
        g.restore();
      };
      if (this.#strip) {
        const items = this.#strips[this.#stripIndex] ?? this.#strips[0];
        if (items?.length) {
          const segment = w / items.length;
          items.forEach(({ icon, text }, i) => {
            const x = i * segment + SPACE.sm;
            paint(icon, x, 10);
            paragraph(g, text, x + 29, 22, segment - 41, { size: TYPE.min, leading: 1.05, lines: 2 });
          });
        } else {
          write(g, "Today’s three", SPACE.md, 22, { size: TYPE.caption });
          this.#today.forEach((entry, i) => paint(entryIcon(entry), w - SPACE.md - (this.#today.length - i) * 31, 10));
        }
        return;
      }
      const spacing = this.#compact ? 25 : 30;
      const line = ({ icon, text }: Line, y: number, size: number = TYPE.caption) => {
        paint(icon, SPACE.md, y - 12);
        write(g, text, SPACE.md + 32, y, { size, width: w - 2 * SPACE.md - 32 });
      };
      line({ icon: "clock-away", text: `Back after ${this.#duration}` }, 24, TYPE.emphasis);
      this.#lines.forEach((item, i) => line(item, 54 + i * spacing));
      if (this.#today.length) {
        const y = 58 + this.#lines.length * spacing;
        g.fillStyle = COLOR.rim;
        g.fillRect(SPACE.md, y - 14, w - 2 * SPACE.md, 1);
        write(g, "Today’s three", SPACE.md, y, { size: TYPE.caption, ink: "soft" });
        if (this.#compact) this.#today.forEach((entry, i) => paint(entryIcon(entry), w - SPACE.md - (this.#today.length - i) * 31, y - 12));
        else this.#today.forEach((entry, i) => line({ icon: entryIcon(entry), text: entry.name }, y + 27 + i * 27));
      }
    }, this.root);
    this.#card.hittable = false;
    this.root.visible = false;
  }

  get announcement() {
    if (!this.root.visible) return "";
    const today = this.#today.length ? ` Today’s three. ${this.#today.map(({ name }) => name).join(", ")}.` : "";
    const recap = this.#lines.length ? ` ${this.#lines.map(({ text }) => text).join(". ")}.` : "";
    return `Back after ${this.#duration}.${recap}${today}`;
  }

  show(recap: AwayRecap, today: readonly NotebookEntry[]) {
    this.#duration = STRINGS.away(recap.seconds * 1000);
    const needs: Line[] = [];
    const sleepLines: Line[] = [];
    if (recap.hungerRose) needs.push({ icon: "need-hungry", text: "Got hungrier" });
    if (recap.thirstRose) needs.push({ icon: "need-thirsty", text: "Got thirstier" });
    if (recap.sleepChange !== null) {
      sleepLines.push({ icon: recap.sleepChange < 0 ? "need-awake" : "need-sleepy", text: recap.sleepChange < 0 ? "Less sleepy" : recap.sleepChange > 0 ? "Sleepier" : "Sleep need held steady" });
      const sleep = recap.slept >= 60 ? STRINGS.away(recap.slept * 1000) : "<1 min";
      sleepLines.push({ icon: "act-sleeping", text: recap.slept > 0 ? `Sleep window · ${sleep}${recap.seconds > 172800 ? " in last 2 days" : ""}` : "Stayed outside its sleep window" });
    }
    if (recap.hungerRose === false && recap.thirstRose === false && !sleepLines.length) needs.push({ icon: "home-fly", text: "Needs held steady" });
    this.#lines = [...needs, ...sleepLines];
    this.#strips = [[{ icon: "clock-away", text: `Back after ${this.#duration}` }]];
    if (needs.length) this.#strips.push(needs);
    if (sleepLines.length) this.#strips.push(sleepLines);
    if (today.length) this.#strips.push([]);
    this.#stripIndex = 0;
    this.#today = today;
    this.#card.invalidate();
    this.#place();
    this.#kit.layer.raise(this.root);
    this.#elapsed = 0;
    this.root.visible = true;
    slideIn(this.root, 0, -SPACE.md);
  }

  layout(layout: HudLayout) {
    this.#layout = layout;
    this.#place();
  }

  update(dt: number, showing: boolean) {
    if (!this.root.visible || !showing) return false;
    const previous = this.#elapsed;
    this.#elapsed += dt;
    const hold = this.#strip ? this.#strips.length * STRIP_HOLD : HOLD;
    if (this.#elapsed >= hold + 0.3) {
      this.root.visible = false;
      return true;
    }
    if (previous < hold && this.#elapsed >= hold) slideOut(this.root, 0, -SPACE.md, 0.3);
    if (this.#strip) {
      const index = Math.min(this.#strips.length - 1, Math.floor(this.#elapsed / STRIP_HOLD));
      if (index !== this.#stripIndex) {
        this.#stripIndex = index;
        this.#card.invalidate();
      }
    }
    return false;
  }

  #place() {
    const layout = this.#layout;
    if (!layout) return;
    const available = layout.hand.y - layout.topClear;
    const compact = available < 340;
    const strip = available < 200;
    if (compact !== this.#compact || strip !== this.#strip) {
      this.#compact = compact;
      this.#strip = strip;
      this.#card.invalidate();
    }
    const w = Math.max(1, Math.min(314, layout.width - 2 * SPACE.md));
    const rows = this.#lines.length * (compact ? 25 : 30);
    const h = strip ? 44 : this.#today.length ? 76 + rows + (compact ? 0 : this.#today.length * 27) : 45 + rows;
    const x = layout.width >= 730 ? layout.badge.x : layout.cx - w / 2;
    this.root.place(x, layout.topClear, w, h);
    this.#glass.place(0, 0, w, h);
    this.#kit.layer.resizeCard(this.#card, w, h);
    this.#card.place(0, 0, w, h);
  }
}
