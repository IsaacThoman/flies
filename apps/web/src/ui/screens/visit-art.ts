import { CODE_LENGTH } from "@fly/net";
import { COLOR, Glass, RADIUS, TYPE, Widget, measure, paragraph, qrCode, write } from "@fly/ui";
import type { Card, Quad, Surface } from "@fly/ui";
import { placeInfo } from "../../places/catalog.ts";
import type { PlaceId } from "../../places/catalog.ts";

export const flyCount = (count: number) => `${count} ${count === 1 ? "fly" : "flies"}`;

export class VisitPrint extends Widget {
  readonly #print: Card;
  readonly #name: string;
  readonly #place: PlaceId;
  #count: string;
  readonly #where: string;
  readonly #wide: boolean;
  #image?: HTMLImageElement;

  constructor(surface: Surface, parent: Quad, id: string, name: string, place: PlaceId, count: string, wide = false) {
    super(surface, id, parent);
    this.#name = name;
    this.#place = place;
    this.#count = count;
    this.#where = placeInfo(place).name;
    this.#wide = wide;
    this.ringRadius = 12;
    this.#print = this.card("postcard", 1, 1, (g, w, h, hits) => {
      this.#paint(g, w, h);
      this.target(hits, 0, 0, w, h);
    });
  }

  get placeId() { return this.#place; }

  set count(count: string) {
    if (count === this.#count) return;
    this.#count = count;
    this.#print.invalidate();
  }

  set image(image: HTMLImageElement) {
    this.#image = image;
    this.#print.invalidate();
  }

  protected layout(w: number, h: number) {
    this.resize(this.#print, w, h);
    this.#print.place(0, 0, w, h);
  }

  #paint(g: CanvasRenderingContext2D, w: number, h: number) {
    g.beginPath();
    g.roundRect(1, 1, w - 2, h - 2, 11);
    g.fillStyle = COLOR.paper;
    g.fill();
    g.strokeStyle = COLOR.rim;
    g.stroke();

    const inset = 5;
    const horizontal = this.#wide && w >= 190;
    const compact = !this.#wide && h < 60;
    const photoW = horizontal ? Math.round(w * 0.36) : w - 2 * inset;
    const photoH = horizontal || compact ? h - 2 * inset : Math.max(6, h - (this.#wide ? 52 : 43));
    g.save();
    g.beginPath();
    g.roundRect(inset, inset, photoW, photoH, 7);
    g.clip();
    g.fillStyle = placeInfo(this.#place).colour;
    g.fillRect(inset, inset, photoW, photoH);
    const image = this.#image;
    if (image) {
      const scale = Math.max(photoW / image.width, photoH / image.height);
      const iw = image.width * scale;
      const ih = image.height * scale;
      g.drawImage(image, inset + (photoW - iw) / 2, inset + (photoH - ih) / 2, iw, ih);
    }
    g.restore();

    if (horizontal) {
      const x = photoW + 16;
      const width = w - x - 8;
      const titleSize = measure(g, this.#name, TYPE.emphasis, 700) <= width ? TYPE.emphasis : TYPE.min;
      const caption = `${this.#where} · ${this.#count}`;
      const stacked = this.#count && (width < 130 || measure(g, caption, TYPE.min) > width);
      write(g, this.#name, x, h / 2 - (stacked ? 17 : this.#count ? 10 : 0), { size: titleSize, weight: 700, width });
      if (stacked) {
        write(g, this.#where, x, h / 2, { size: TYPE.min, ink: "soft", width });
        write(g, this.#count, x, h / 2 + 17, { size: TYPE.min, weight: 650, ink: "soft", width });
      } else if (this.#count) write(g, caption, x, h / 2 + 14, { size: TYPE.min, ink: "soft", width });
    } else if (this.#wide) {
      paragraph(g, this.#name, w / 2, h - 28, w - 10, { size: TYPE.min, align: "center", lines: 2, leading: 1.03 });
      if (this.#count) write(g, this.#count, w / 2, h - 9, { size: TYPE.min, ink: "soft", align: "center", width: w - 10 });
    } else {
      if (compact) {
        const fade = g.createLinearGradient(0, 4, 0, h);
        fade.addColorStop(0, "rgba(255, 255, 255, 0)");
        fade.addColorStop(0.40, "rgba(255, 255, 255, 0.9)");
        fade.addColorStop(1, COLOR.paper);
        g.fillStyle = fade;
        g.fillRect(3, 3, w - 6, h - 6);
      }
      paragraph(g, this.#name, w / 2, h - 19, w - (compact ? 2 : 7), { size: TYPE.min, weight: 650, align: "center", lines: 2, leading: 1.03 });
      if (this.#count) {
        const badge = this.#count.split(" ")[0];
        const bw = 16 + 8 * badge.length;
        const bx = w - bw - 8;
        g.beginPath();
        g.roundRect(bx, 8, bw, 19, 9);
        g.fillStyle = COLOR.paper;
        g.fill();
        write(g, badge, bx + bw / 2, 17.5, { size: TYPE.min, align: "center" });
      }
    }
  }
}

export class VisitLine extends Widget {
  readonly #text: Card;
  readonly #label: string;
  #detail: string;
  readonly #colours: readonly string[];
  readonly #glass = new Glass();

  constructor(surface: Surface, parent: Quad, id: string, label: string, detail: string, colours: readonly string[], options: { locked?: boolean; remove?: boolean; readOnly?: boolean } = {}) {
    super(surface, id, parent, !options.readOnly);
    this.#label = label;
    this.#detail = detail;
    this.#colours = colours;
    this.layer.add(this.#glass, this.root);
    this.#glass.radius = this.ringRadius = RADIUS.control;
    const lock = options.locked ? this.layer.sprite(this.kit.icon("lock"), this.root) : null;
    lock?.place(8, 9, 26, 26);
    this.#text = this.card("row", 1, 1, (g, w, h, hits) => {
      let x = 12;
      for (const colour of this.#colours) {
        g.beginPath();
        g.arc(x + 5, h / 2, 5, 0, Math.PI * 2);
        g.fillStyle = colour;
        g.fill();
        x += 13;
      }
      if (lock) x = 36;
      if (options.remove) write(g, "Remove", w - 12, h / 2, { size: TYPE.min, ink: "soft", align: "right" });
      write(g, this.#label, x, this.#detail ? h / 2 - 9 : h / 2, { size: TYPE.label, width: w - x - (options.remove ? 70 : 9) });
      if (this.#detail) write(g, this.#detail, x, h / 2 + 10, { size: TYPE.min, ink: "soft", width: w - x - 9 });
      if (!options.readOnly) this.target(hits, 0, 0, w, h);
    });
  }

  set detail(detail: string) {
    if (detail === this.#detail) return;
    this.#detail = detail;
    this.#text.invalidate();
  }

  protected layout(w: number, h: number) {
    this.#glass.place(0, 0, w, h);
    this.resize(this.#text, w, h);
    this.#text.place(0, 0, w, h);
  }
}

export function paintInvite(g: CanvasRenderingContext2D, w: number, h: number, code: string, link: string) {
  const half = code.length / 2;
  const grouped = `${code.slice(0, half)}  ${code.slice(half)}`.toUpperCase();
  if (!link) {
    write(g, "Table code", 0, 11, { size: TYPE.caption, ink: "soft", width: w });
    write(g, grouped, 0, h - 14, { size: TYPE.emphasis, width: w });
    return;
  }
  const qr = qrCode(link);
  const side = Math.min(w - 12, h - 38);
  const x = Math.round((w - side) / 2);
  const y = Math.round((h - 38 - side) / 2);
  g.fillStyle = "#ffffff";
  g.beginPath();
  g.roundRect(x, y, side, side, 10);
  g.fill();
  if (qr) {
    // Whole modules with four modules of quiet space on each side.
    const unit = Math.floor(side / (qr.size + 8));
    const left = Math.round((w - qr.size * unit) / 2);
    const top = Math.round(y + (side - qr.size * unit) / 2);
    g.fillStyle = COLOR.ink;
    g.beginPath();
    for (let row = 0; row < qr.size; row++) {
      for (let col = 0; col < qr.size; col++) {
        if (qr.modules[row * qr.size + col]) g.rect(left + col * unit, top + row * unit, unit, unit);
      }
    }
    g.fill();
  }
  write(g, grouped, w / 2, h - 19, { size: TYPE.emphasis, align: "center", width: w - 8 });
}

export class VisitCode extends Widget {
  readonly #plate = new Glass();
  readonly #face: Card;
  #value = "";
  #caret = -1;

  constructor(surface: Surface, parent: Quad, id: string) {
    super(surface, id, parent);
    this.layer.add(this.#plate, this.root);
    this.#plate.radius = this.ringRadius = RADIUS.control;
    this.#face = this.card("slots", 1, 1, (g, w, h, hits) => {
      const gap = 10;
      const slot = Math.min(31, Math.floor((w - 22 - gap) / CODE_LENGTH));
      const start = (w - slot * CODE_LENGTH - gap) / 2;
      for (let i = 0; i < CODE_LENGTH; i++) {
        const x = start + i * slot + (i >= CODE_LENGTH / 2 ? gap : 0);
        const char = this.#value[i];
        write(g, char || "–", x + slot / 2, h / 2, {
          size: TYPE.emphasis, ink: char ? "ink" : "soft", align: "center",
        });
        if (i === this.#caret || (i === CODE_LENGTH - 1 && this.#caret === CODE_LENGTH)) {
          g.fillStyle = COLOR.aquaDeep;
          g.fillRect(x + (this.#caret === CODE_LENGTH ? slot - 1 : 0), h / 2 - 10, 2, 20);
        }
      }
      this.target(hits, 0, 0, w, h);
    });
  }

  setValue(value: string, caret: number) {
    if (this.#value === value && this.#caret === caret) return;
    this.#value = value;
    this.#caret = caret;
    this.#face.invalidate();
  }

  protected layout(w: number, h: number) {
    this.#plate.place(0, 0, w, h);
    this.resize(this.#face, w, h);
    this.#face.place(0, 0, w, h);
  }
}
