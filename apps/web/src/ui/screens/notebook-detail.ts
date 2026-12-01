import { Button, Glass, Group, RADIUS, Scrim, SIZE, SPACE, StampEmblem, Surface, TYPE, drawIcon, lines, measure, paragraph, roundedRect, slideIn, write } from "@fly/ui";
import type { AtlasImage, Kit, KitPoint, IconId, Sprite } from "@fly/ui";
import type { RemoteButton } from "@fly/contracts";
import type { Frame } from "../../display.ts";
import type { NotebookEntry } from "../../notebook/catalog.ts";
import type { Seal } from "../../notebook/notebook.ts";
import { drawSealedEnvelope, sealDescription, sealIcon } from "../seals.ts";
import { safeRect } from "../layout.ts";
import { STRINGS } from "../strings.ts";
import { entryIcon, momentLabel, notebookLayout } from "./notebook-model.ts";

export type Detail = {
  title: string;
  icon: IconId;
  silhouette?: boolean;
  stamp?: boolean;
  seal?: Seal;
  tryMoment?: (entry: NotebookEntry) => Detail["action"];
  note?: string;
  facts?: readonly string[];
  stars?: number;
  action?: { label: string; run: () => void };
  slots?: readonly [boolean, boolean, boolean];
};

const SLOT_ICONS = ["view-eyes", "stamp-place", "star"] as const;
const SLOT_NAMES = STRINGS.notebook.observationSlots;

export class NotebookDetail {
  readonly surface: Surface;
  readonly #scrim: Scrim;
  readonly #sheet: Group;
  readonly #picture: Sprite;
  readonly #print: Group;
  readonly #mat: Scrim;
  readonly #shadow: Scrim;
  readonly #stars: Sprite[];
  readonly #paper;
  readonly #close: Button;
  readonly #album: Button;
  readonly #try: Button;
  #frame: Frame;
  #detail: Detail | null = null;
  #openPhoto: (() => void) | null = null;
  #stamp: StampEmblem | null = null;

  constructor(kit: Kit, frame: Frame, close: () => void) {
    this.#frame = frame;
    this.surface = new Surface(kit, "notebook");
    this.surface.semanticModal = true;
    this.surface.root.visible = false;
    this.#scrim = kit.layer.add(new Scrim(0.04, 0.12, 0.19, 0.38), this.surface.content);
    this.#sheet = kit.layer.add(new Group(), this.surface.content);
    this.#sheet.originX = 0.5;
    const backing = kit.layer.add(new Glass(), this.#sheet);
    backing.radius = RADIUS.panel;
    backing.shadow = 0.62;
    this.#paper = kit.layer.card("notebook:detail", 1, 1, (g, w, h) => this.#paint(g, w, h), backing);
    this.#paper.hittable = false;
    this.#print = kit.layer.add(new Group(), this.#sheet);
    this.#shadow = kit.layer.add(new Scrim(0.24, 0.22, 0.18, 0.29), this.#print);
    this.#shadow.feather = 5;
    this.#mat = kit.layer.add(new Scrim(1, 1, 0.977), this.#print);
    this.#picture = kit.layer.sprite(kit.icon("entry-unseen"), this.#print);
    this.#stars = Array.from({ length: 3 }, () => kit.layer.sprite(kit.icon("star"), this.#sheet));
    this.#close = new Button(this.surface, "detail:close", { icon: "close" }, this.#sheet);
    this.#close.semantic = { name: "Back" };
    this.#close.glass.shadow = 0.5;
    this.#close.onActivate = close;
    this.#album = new Button(this.surface, "detail:album", {
      label: STRINGS.home.album, icon: "home-album", primary: true,
    }, this.#sheet);
    this.#album.glass.shadow = 0.66;
    this.#album.onActivate = () => this.#openPhoto?.();
    this.#try = new Button(this.surface, "detail:try", { label: "", primary: true }, this.#sheet);
    this.#try.onActivate = () => this.#detail?.action?.run();
  }

  get pane() { return this.open ? this.#sheet : null; }

  get open() { return this.#detail !== null; }

  get accessBody() {
    const detail = this.#detail;
    if (!detail) return "";
    return [
      detail.silhouette ? STRINGS.notebook.unseenSighting : detail.title,
      detail.stamp === undefined ? "" : detail.stamp ? STRINGS.notebook.earned : STRINGS.notebook.unearned,
      detail.seal ? sealDescription(detail.seal) : detail.note,
      ...(detail.facts ?? []),
      detail.stars === undefined ? "" : STRINGS.album.score(detail.stars),
      ...(detail.slots?.map((done, i) => `${SLOT_NAMES[i]}: ${done ? STRINGS.notebook.earned : STRINGS.notebook.unearned}`) ?? []),
    ].filter(Boolean).join(". ");
  }

  show(detail: Detail, showFocus: boolean) {
    this.#detail = detail;
    this.#openPhoto = null;
    this.#album.root.visible = false;
    this.#syncTry(detail);
    this.#picture.image = this.surface.kit.icon(detail.icon);
    this.#shadow.visible = this.#mat.visible = false;
    this.#picture.silhouette = !!detail.silhouette;
    if (detail.silhouette) this.#picture.tint(0.42, 0.35, 0.31);
    else this.#picture.tint(1, 1, 1);
    this.#picture.opacity = detail.silhouette ? 0.62 : 1;
    this.#picture.visible = detail.stamp === undefined && !detail.seal;
    if (this.#stamp) this.surface.drop(this.#stamp);
    this.#stamp = detail.stamp === undefined ? null : new StampEmblem(this.surface, "detail:stamp",
      { icon: detail.icon, earned: detail.stamp, focusable: false }, this.#print);
    if (this.#stamp) this.#stamp.semanticVisible = () => false;
    this.#paper.invalidate();
    this.surface.root.visible = true;
    this.surface.kit.layer.raise(this.surface.root);
    this.layout(this.#frame);
    this.surface.focusOn(detail.action ? this.#try : this.#close);
    this.surface.showFocus(showFocus);
    slideIn(this.#sheet, 0, 36);
  }

  updateSeal(seal: Seal) {
    const detail = this.#detail;
    if (!detail?.seal || detail.seal.have === seal.have && detail.seal.moment === seal.moment) return;
    detail.seal = seal;
    this.#syncTry(detail);
    this.layout(this.#frame);
    this.#paper.invalidate();
    if (!this.surface.focus.current?.focusable) this.surface.focusOn(this.#close);
  }

  #syncTry(detail: Detail) {
    if (detail.seal) detail.action = detail.seal.moment && detail.tryMoment?.(detail.seal.moment);
    this.#try.root.visible = !!detail.action;
    this.#try.label = detail.action?.label ?? "";
  }

  picture(image: AtlasImage, openPhoto: () => void) {
    this.#picture.image = image;
    this.#shadow.visible = this.#mat.visible = true;
    this.#picture.tint(1, 1, 1);
    this.#picture.opacity = 1;
    this.#openPhoto = openPhoto;
    this.#album.root.visible = true;
    this.layout(this.#frame);
  }

  hide() {
    this.#detail = null;
    this.#openPhoto = null;
    this.surface.root.visible = false;
    if (this.#stamp) this.surface.drop(this.#stamp);
    this.#stamp = null;
  }

  press(button: RemoteButton, repeat: boolean) {
    if (this.surface.press(button, repeat) === "back") this.#close.onActivate?.(0);
  }

  point(point: KitPoint) {
    this.surface.point(point);
  }

  layout(frame: Frame) {
    this.#frame = frame;
    const safe = safeRect(frame);
    const layer = this.surface.kit.layer;
    const wide = safe.w >= 420 && safe.w > safe.h && this.#detail?.stamp === undefined;
    const book = notebookLayout(frame);
    const print = !this.#detail || !!this.#detail.facts;
    const stamp = this.#detail?.stamp !== undefined;
    const seal = this.#detail?.seal;
    const maxWidth = stamp || seal ? 382 : wide ? Math.min(550, book.w) : 360;
    const maxHeight = seal ? 253 : stamp ? 274 : wide ? 308 : print ? 465 : 348;
    const w = Math.max(1, Math.min(maxWidth, safe.w - 24));
    const h = Math.max(1, Math.min(maxHeight, safe.h - 20));
    this.#scrim.place(0, 0, frame.design.width, frame.design.height);
    const sheetX = book.side ? book.x + book.w - w : safe.x + (safe.w - w) / 2;
    this.#scrim.opacity = book.side ? 0.16 : 0.38;
    this.#sheet.place(sheetX, safe.y + (safe.h - h) * (wide ? 0.5 : 0.78), w, h);
    this.#paper.invalidate();
    const backing = this.#paper.parent!;
    backing.place(0, 0, w, h);
    layer.resizeCard(this.#paper, w - 4, h - 4);
    this.#paper.place(2, 2, w - 4, h - 4);
    const width = wide ? w * 0.34 - 12 : w - 52;
    const height = stamp ? 54 : wide ? h - 125 : print ? Math.min(150, h * (w < 270 ? 0.25 : 0.30)) : 75;
    const image = this.#picture.image;
    const scale = Math.min(width / image.w, height / image.h, this.#openPhoto ? Infinity : this.#detail?.silhouette ? 1.25 : 1.75);
    const cx = wide ? w * 0.19 : w / 2;
    const cy = wide ? (h - 73) / 2 - 10 : height / 2 + 12;
    const pw = image.w * scale;
    const ph = image.h * scale;
    this.#print.place(cx - pw / 2, cy - ph / 2, pw, ph);
    this.#print.rotation = this.#openPhoto ? -0.035 : 0;
    this.#picture.place(0, 0, pw, ph);
    this.#stamp?.place(0, 0, pw, ph);
    this.#mat.place(-7, -7, pw + 14, ph + 19).radius = 2;
    this.#shadow.place(-7, -4, pw + 14, ph + 19).radius = 2;
    const stars = this.#detail?.stars ?? 0;
    for (let i = 0; i < this.#stars.length; i++) {
      this.#stars[i].visible = i < stars;
      this.#stars[i].place(cx + 19 * (i - stars / 2), cy + ph / 2 + (this.#openPhoto ? 11 : 2), 19, 19);
    }
    const y = h - SIZE.pill - SPACE.lg;
    this.#try.root.visible = !!this.#detail?.action;
    const actions = Number(this.#album.root.visible) + Number(this.#try.root.visible);
    const closeW = SIZE.pill;
    const gap = SPACE.sm;
    const albumW = Math.min(160, (w - closeW - gap * actions - 2 * SPACE.sm) / Math.max(1, actions));
    this.#album.icon = actions === 2 && albumW < 120 ? undefined : "home-album";
    const x = (w - closeW - actions * (gap + albumW)) / 2;
    this.#close.place(x, y, closeW, SIZE.pill);
    this.#album.place(x + closeW + gap, y, albumW, SIZE.pill);
    this.#try.place(x + closeW + gap + (this.#album.root.visible ? albumW + gap : 0), y, albumW, SIZE.pill);
  }

  #paint(g: CanvasRenderingContext2D, w: number, h: number) {
    const detail = this.#detail;
    if (!detail) return;
    g.beginPath();
    g.roundRect(0, 0, w, h, RADIUS.panel - 2);
    g.clip();
    const sheen = g.createLinearGradient(0, 0, 0, h);
    sheen.addColorStop(0, "#ffffff");
    sheen.addColorStop(0.46, detail.stamp !== undefined ? "#fffaf1" : "#fffdf6");
    sheen.addColorStop(1, detail.stamp !== undefined ? "#f7edda" : "#f2f5f5");
    g.fillStyle = sheen;
    g.fillRect(0, 0, w, h);
    if (detail.stamp !== undefined) {
      g.strokeStyle = "rgba(142, 112, 61, 0.26)";
      g.beginPath();
      g.roundRect(8, 8, w - 16, h - 16, RADIUS.control);
      g.stroke();
    } else if (detail.silhouette) {
      g.beginPath();
      g.moveTo(w - 26, 0);
      g.lineTo(w - 26, 24);
      g.lineTo(w, 24);
      g.closePath();
      g.fillStyle = "#e2edf1";
      g.fill();
    }
    if (detail.seal) {
      const { seal } = detail;
      const words = STRINGS.seals;
      const cx = w / 2;
      const top = h < 240 ? 6 : 13;
      const envelopeH = h < 240 ? 41 : 54;
      drawSealedEnvelope(g, detail.icon, cx - 45, top, 90, envelopeH);
      const titleY = top + envelopeH + 21;
      paragraph(g, detail.title, cx, titleY, w - 24, { size: TYPE.emphasis, align: "center", lines: 2 });
      if (seal.moment) {
        const size = TYPE.min;
        const y = titleY + 49;
        // The moment to set up, and beside it, where it fits, the one a watcher can see.
        const moments = [seal.moment, seal.watching !== seal.moment ? seal.watching : undefined]
          .flatMap((entry) => entry ? [{ icon: entryIcon(entry), label: momentLabel(entry) }] : []);
        const or = ` ${words.or} `;
        const widths = moments.map(({ label }) => measure(g, label, size) + 26);
        const both = widths.reduce((sum, width) => sum + width, 0) + measure(g, or, size) <= w - 24;
        const shown = both ? moments : moments.slice(0, 1);
        let x = cx - (both ? widths.reduce((sum, width) => sum + width, 0) + measure(g, or, size) : widths[0]) / 2;
        write(g, `${words.opensWhen}:`, cx, titleY + 26, { size, align: "center", ink: "soft" });
        shown.forEach(({ icon, label }, i) => {
          if (i) {
            write(g, or, x, y, { size, ink: "soft" });
            x += measure(g, or, size);
          }
          sealIcon(g, icon, x + 10, y, 21);
          write(g, label, x + 26, y, { size });
          x += widths[i];
        });
      }
      write(g, seal.moment ? words.orAtCount(seal.count, seal.have) : words.atCount(seal.count, seal.have),
        cx, titleY + (seal.moment ? 72 : 39), { size: TYPE.min, align: "center", ink: "soft", width: w - 24 });
      return;
    }
    const stamp = detail.stamp !== undefined;
    const safe = safeRect(this.#frame);
    const wide = !stamp && safe.w >= 420 && safe.w > safe.h;
    const x = wide ? w * 0.67 : w / 2;
    const width = wide ? w * 0.62 - 12 : w - 28;
    const paperY = this.#paper.y;
    const printBottom = this.#print.y + this.#print.h;
    const stars = detail.stars ?? 0;
    const artBottom = printBottom + (stars ? 34 : this.#openPhoto ? 16 : 0);
    const first = wide ? 12 : artBottom - paperY + 9;
    const bodyBottom = h - SIZE.pill - SPACE.lg - 3;
    const titleSize = h < 275 ? TYPE.label : w < 400 ? TYPE.emphasis : TYPE.heading;
    const compact = h < 275;
    const factSize = compact ? TYPE.min : TYPE.caption;
    const align = "center" as const;
    const title = lines(g, detail.title, width, titleSize, 3);
    let y = first;
    for (const line of title) {
      write(g, line, x, y + titleSize / 2, { size: titleSize, align });
      y += titleSize + 1;
    }
    y += 6;
    if (detail.note) {
      const size = compact ? TYPE.min : TYPE.label;
      const pitch = size + 3;
      const rows = lines(g, detail.note, width, size, Math.max(1, Math.floor((bodyBottom - y) / pitch)), 400);
      for (const line of rows) {
        write(g, line, x, y + pitch / 2, { size, align, ink: "soft", weight: 400 });
        y += pitch;
      }
    }
    if (!detail.facts) return;
    const slotHeight = detail.slots ? compact ? 42 : 62 : 0;
    const factPitch = factSize + 3;
    for (const fact of detail.facts) {
      const max = Math.max(1, Math.floor((bodyBottom - slotHeight - y) / factPitch));
      for (const line of lines(g, fact, width, factSize, Math.min(2, max), 400)) {
        write(g, line, x, y + factPitch / 2, { size: factSize, align, ink: "soft", weight: 400 });
        y += factPitch;
      }
    }
    if (!detail.slots) return;
    const span = width / 3;
    const slotY = bodyBottom - slotHeight;
    const d = compact ? 17 : 26;
    for (let i = 0; i < detail.slots.length; i++) {
      const cx = x + (i - 1) * span;
      const done = detail.slots[i];
      g.save();
      g.translate(cx - d / 2, slotY);
      roundedRect(g, 0, 0, d, d, 6);
      g.fillStyle = done ? "#ddf3eb" : "#e8eef0";
      g.fill();
      g.globalAlpha = done ? 1 : 0.34;
      g.translate(2, 2);
      drawIcon(g, SLOT_ICONS[i], d - 4);
      g.restore();
      const style = { size: TYPE.min, width: span + 8, align, ink: "soft" } as const;
      write(g, STRINGS.notebook.observationSlotLabels[i], cx, slotY + d + 7, style);
      if (i === 1) write(g, STRINGS.notebook.seenAtNight, cx, slotY + d + 21, style);
    }
  }
}
