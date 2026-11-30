import { Button, Glass, Group, RADIUS, Scrim, SIZE, SPACE, StampEmblem, Surface, TYPE, drawIcon, measure, paragraph, roundedRect, slideIn, write } from "@fly/ui";
import type { AtlasImage, Kit, KitPoint, IconId, Sprite } from "@fly/ui";
import type { RemoteButton } from "@fly/contracts";
import type { Frame } from "../../display.ts";
import type { NotebookEntry } from "../../notebook/catalog.ts";
import type { Seal } from "../../notebook/notebook.ts";
import { drawSealedEnvelope, sealDescription, sealIcon, sealMomentIcon } from "../seals.ts";
import { safeRect } from "../layout.ts";
import { STRINGS } from "../strings.ts";
import { momentLabel, notebookLayout } from "./notebook-model.ts";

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
    const wide = safe.w >= 420 && safe.w > safe.h;
    const book = notebookLayout(frame);
    const print = !this.#detail || !!this.#detail.facts;
    const stamp = this.#detail?.stamp !== undefined;
    const seal = this.#detail?.seal;
    const maxWidth = stamp || seal ? 382 : book.side ? Math.min(480, safe.w * 0.66) : wide ? 550 : 360;
    const maxHeight = seal ? 253 : stamp ? 246 : print ? (wide ? 308 : 465) : wide ? 198 : 256;
    const w = Math.max(1, Math.min(maxWidth, safe.w - 24));
    const h = Math.max(1, Math.min(maxHeight, safe.h - 20));
    this.#scrim.place(0, 0, frame.design.width, frame.design.height);
    const sheetX = book.side ? book.x + book.w - w : safe.x + (safe.w - w) / 2;
    this.#scrim.opacity = book.side ? 0.16 : 0.38;
    this.#sheet.place(sheetX, safe.y + (safe.h - h) * (wide ? 0.5 : 0.78), w, h);
    const backing = this.#paper.parent!;
    backing.place(0, 0, w, h);
    layer.resizeCard(this.#paper, w - 4, h - 4);
    this.#paper.place(2, 2, w - 4, h - 4);
    const width = wide && !stamp ? w * 0.45 : w - 52;
    const height = stamp ? 78 : wide ? h - 100 : h * 0.41;
    const image = this.#picture.image;
    const scale = Math.min(width / image.w, height / image.h, this.#openPhoto ? Infinity : this.#detail?.silhouette ? 1.25 : 1.75);
    const cx = wide && !stamp ? w * 0.257 : w / 2;
    const cy = stamp ? 55 : wide ? (h - 63) / 2 : height / 2 + (print ? 20 : 10);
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
    const two = this.#album.root.visible || this.#try.root.visible;
    const closeW = SIZE.pill;
    const albumW = Math.min(154, w - closeW - 3 * SPACE.sm);
    const gap = SPACE.lg;
    const x = two ? (w - closeW - gap - albumW) / 2 : (w - closeW) / 2;
    this.#close.place(x, y, closeW, SIZE.pill);
    this.#album.place(x + closeW + gap, y, albumW, SIZE.pill);
    this.#try.place(x + closeW + gap, y, albumW, SIZE.pill);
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
        const label = momentLabel(seal.moment);
        const size = TYPE.min;
        const lineW = measure(g, label, size) + 26;
        write(g, `${words.opensWhen}:`, cx, titleY + 26, { size, align: "center", ink: "soft" });
        sealIcon(g, sealMomentIcon(seal), cx - lineW / 2 + 10, titleY + 49, 21);
        write(g, label, cx - lineW / 2 + 26, titleY + 49, { size });
      }
      write(g, seal.moment ? words.orAtCount(seal.count, seal.have) : words.atCount(seal.count, seal.have),
        cx, titleY + (seal.moment ? 72 : 39), { size: TYPE.min, align: "center", ink: "soft", width: w - 24 });
      return;
    }
    const stamp = detail.stamp !== undefined;
    const safe = safeRect(this.#frame);
    const wide = !stamp && safe.w >= 420 && safe.w > safe.h;
    const x = wide ? w * 0.73 : w / 2;
    const y = stamp ? 109 : wide ? (detail.facts ? h * 0.17 : h * 0.28) : detail.slots ? h * 0.44 : h * 0.46;
    const width = wide ? w * 0.46 : w - 36;
    const size = wide || stamp ? TYPE.heading : TYPE.emphasis;
    const titleH = paragraph(g, detail.title, x, y, width, { size, align: "center", lines: 2, leading: 1.1 });
    if (detail.note) paragraph(g, detail.note, x, y + titleH / 2 + (wide ? 30 : 24), width,
      { size: TYPE.label, align: "center", lines: 4, ink: "soft", weight: 400 });
    const facts = detail.facts;
    if (facts) {
      const baseline = y + titleH / 2 + 18;
      g.strokeStyle = "rgba(52, 109, 139, 0.14)";
      g.beginPath();
      for (let i = 0; i < facts.length; i++) {
        const rule = baseline + i * 26 + 12.5;
        g.moveTo(x - width / 2 + 4, rule);
        g.lineTo(x + width / 2 - 4, rule);
      }
      g.stroke();
      for (let i = 0; i < facts.length; i++) write(g, facts[i], x, baseline + i * 26,
        { size: TYPE.label, width, align: "center", ink: "soft", weight: 400 });
      if (detail.slots) {
        const span = width / 3;
        const slotY = h - SIZE.pill - SPACE.lg - 66;
        for (let i = 0; i < detail.slots.length; i++) {
          const cx = x + (i - 1) * span;
          const done = detail.slots[i];
          g.save();
          g.translate(cx - 14, slotY);
          roundedRect(g, 0, 0, 28, 28, 8);
          g.fillStyle = done ? "#ddf3eb" : "#e8eef0";
          g.fill();
          g.globalAlpha = done ? 1 : 0.34;
          g.translate(4, 4);
          drawIcon(g, SLOT_ICONS[i], 20);
          g.restore();
          const style = { size: TYPE.min, width: span, align: "center", ink: "soft" } as const;
          write(g, STRINGS.notebook.observationSlotLabels[i], cx, slotY + 38, style);
          if (i === 1) write(g, STRINGS.notebook.seenAtNight, cx, slotY + 53, style);
        }
      }
    } else {
      g.strokeStyle = "rgba(52, 109, 139, 0.10)";
      g.beginPath();
      const y = stamp ? 169.5 : h - 67.5;
      g.moveTo(x - width / 2, y);
      g.lineTo(x + width / 2, y);
      g.stroke();
    }
  }
}
