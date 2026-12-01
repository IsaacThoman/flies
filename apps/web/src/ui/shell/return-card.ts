import { COLOR, Glass, Group, RADIUS, SPACE, TYPE, drawIcon, measure, slideIn, slideOut, write } from "@fly/ui";
import type { Card, IconId, Kit, Quad } from "@fly/ui";
import type { AwayRecap } from "../../fly-record.ts";
import { NOTABLE_NEEDS } from "../../life.ts";
import { ENTRY_BY_ID } from "../../notebook/catalog.ts";
import type { NotebookEntry } from "../../notebook/catalog.ts";
import { nextSeals, plausibleHere, sightedToday } from "../../notebook/notebook.ts";
import type { NotebookDocument, SightingContext } from "../../notebook/notebook.ts";
import type { HudLayout } from "../layout.ts";
import { unlock } from "../unlock.ts";
import { entryIcon } from "../screens/notebook-model.ts";
import { STRINGS } from "../strings.ts";

const WORDS = STRINGS.returning;
const HOLD = 8;
const STRIP_HOLD = 2.4;
const HEAD_H = 43;
const ROW_H = 29;
const REACH_H = 43;
const FOOT_H = 43;

type Line = { icon: IconId; text: string };
type Story = {
  head: Line;
  lines: Line[];
  reach?: { icon: IconId; name: string; progress: string; spokenProgress: string; almost: boolean };
  today: NotebookEntry[];
};

export function returnStory(recap: AwayRecap, doc: NotebookDocument, date: string, context: SightingContext): Story {
  const lines: Line[] = [];
  if (recap.slept >= 60) lines.push({
    icon: "act-sleeping",
    text: recap.seconds > 2 * 86400 ? WORDS.nights : WORDS.slept(recap.slept),
  });
  if (recap.hungerRose && recap.hunger >= NOTABLE_NEEDS.hunger) lines.push({ icon: "need-hungry", text: WORDS.hungry });
  if (recap.thirstRose && recap.thirst >= NOTABLE_NEEDS.thirst) lines.push({ icon: "need-thirsty", text: WORDS.thirsty });

  const [seal] = nextSeals(doc, 1);
  let reach: Story["reach"];
  // In reach: two sightings from its count, or a moment that can happen here, by hand or by watching.
  const near = seal && (seal.count - seal.have <= 2 || [seal.moment, seal.watching].some((entry) => entry && plausibleHere(entry, doc, context)));
  if (seal && near) {
    const almost = seal.have >= seal.count - 1;
    reach = {
      ...unlock(seal.id), almost,
      progress: almost ? WORDS.almost : STRINGS.notebook.count(seal.have, seal.count),
      spokenProgress: almost ? WORDS.almost : STRINGS.seals.progress(seal.have, seal.count),
    };
  }

  const picks = doc.today?.date === date ? doc.today.entries : [];
  const done = doc.stamps.includes(`day:${date}`) || picks.every((id) => sightedToday(doc, id));
  const today = done ? [] : picks.flatMap((id) => ENTRY_BY_ID[id] ?? []);
  return { head: { icon: "clock-away", text: WORDS.away(STRINGS.away(recap.seconds * 1000)) }, lines, reach, today };
}

export class ReturnCard {
  readonly root = new Group();
  readonly #glass = new Glass();
  readonly #card: Card;
  readonly #kit: Kit;
  #elapsed = 0;
  #story: Story | null = null;
  #layout: HudLayout | null = null;
  #strip = false;
  #stripIndex = 0;

  get active() { return this.#story !== null; }

  constructor(kit: Kit, parent: Quad) {
    this.#kit = kit;
    const { layer } = kit;
    layer.add(this.root, parent);
    layer.add(this.#glass, this.root);
    this.#glass.radius = RADIUS.panel;
    this.#glass.shadow = 0.65;
    this.#card = layer.card("play:return", 1, 1, (g, w) => {
      const story = this.#story;
      if (!story) return;
      const { head, lines, reach, today } = story;
      const icon = (id: IconId, x: number, y: number, size = 24) => {
        g.save();
        g.translate(x, y - size / 2);
        drawIcon(g, id, size);
        g.restore();
      };
      const line = (item: Line, y: number, heading = false) => {
        icon(item.icon, SPACE.md, y);
        write(g, item.text, SPACE.md + 32, y, { size: heading ? TYPE.emphasis : TYPE.caption, width: w - 2 * SPACE.md - 32 });
      };
      const inReach = (y: number) => {
        if (!reach) return;
        icon("place-envelope", SPACE.md, y, 26);
        icon(reach.icon, SPACE.md + 26, y, 21);
        const textX = SPACE.md + 55;
        const width = w - SPACE.md - textX;
        write(g, reach.name, textX, y - 8, { size: TYPE.caption, width });
        let progressX = textX;
        if (!reach.almost) {
          write(g, WORDS.inReach, textX, y + 9, { size: TYPE.min, ink: "soft" });
          const countX = textX + measure(g, WORDS.inReach, TYPE.min) + SPACE.sm;
          icon("home-notebook", countX, y + 9, 15);
          progressX = countX + 19;
        }
        write(g, reach.progress, progressX, y + 9, { size: TYPE.min, ink: "soft", width: w - SPACE.md - progressX });
      };
      const picks = (y: number) => {
        today.forEach((entry, i) => icon(entryIcon(entry), SPACE.md + i * 28, y));
        write(g, STRINGS.notebook.today, SPACE.md + today.length * 28 + 4, y, { size: TYPE.caption, ink: "soft" });
      };
      if (this.#strip) {
        const i = this.#stripIndex;
        if (i === 0) line(head, HEAD_H / 2, true);
        else if (i <= lines.length) line(lines[i - 1], HEAD_H / 2);
        else if (reach && i === lines.length + 1) inReach(HEAD_H / 2);
        else picks(HEAD_H / 2);
        return;
      }
      line(head, HEAD_H / 2, true);
      let y = HEAD_H;
      for (const item of lines) {
        line(item, y + ROW_H / 2);
        y += ROW_H;
      }
      if (reach) {
        inReach(y + REACH_H / 2);
        y += REACH_H;
      }
      if (today.length) {
        g.fillStyle = COLOR.rim;
        g.fillRect(SPACE.md, y + 3, w - 2 * SPACE.md, 1);
        picks(y + 23);
      }
    }, this.root);
    this.#card.hittable = false;
    this.root.visible = false;
  }

  get announcement() {
    const story = this.#story;
    if (!this.root.visible || !story) return "";
    const { head, lines, reach, today } = story;
    const spoken = [head.text, ...lines.map(({ text }) => text)];
    if (reach) spoken.push(`${WORDS.inReach}. ${reach.name}. ${reach.spokenProgress}`);
    if (today.length) spoken.push(`${STRINGS.notebook.sightings}. ${today.map(({ name }) => name).join(", ")}`);
    return spoken.join(". ") + ".";
  }

  show(story: Story) {
    this.#story = story;
    this.#stripIndex = 0;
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

  dismiss() {
    this.#story = null;
    this.root.visible = false;
  }

  update(dt: number, showing: boolean) {
    const story = this.#story;
    if (!story) return false;
    this.root.visible = showing;
    if (!showing) return false;
    const previous = this.#elapsed;
    this.#elapsed += dt;
    const pages = 1 + story.lines.length + Number(!!story.reach) + Number(!!story.today.length);
    const hold = this.#strip ? pages * STRIP_HOLD : HOLD;
    if (this.#elapsed >= hold + 0.3) {
      this.dismiss();
      return true;
    }
    if (previous < hold && this.#elapsed >= hold) slideOut(this.root, 0, -SPACE.md, 0.3);
    if (this.#strip) {
      const index = Math.min(pages - 1, Math.floor(this.#elapsed / STRIP_HOLD));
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
    const story = this.#story;
    const h = HEAD_H + (story ? story.lines.length * ROW_H + (story.reach ? REACH_H : 0) + (story.today.length ? FOOT_H : 8) : 0);
    const strip = layout.hand.y - layout.topClear < Math.max(200, h);
    if (strip !== this.#strip) {
      this.#strip = strip;
      this.#card.invalidate();
    }
    const w = Math.max(1, Math.min(280, layout.width - 2 * SPACE.md));
    const height = strip ? HEAD_H : h;
    const x = layout.width >= 730 ? layout.badge.x : layout.cx - w / 2;
    this.root.place(x, layout.topClear, w, height);
    this.#glass.place(0, 0, w, height);
    this.#kit.layer.resizeCard(this.#card, w, height);
    this.#card.place(0, 0, w, height);
  }
}
