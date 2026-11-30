import { KIT_HIT, Scrim, Target, TYPE, Widget, drawIcon, measure, roundedRect, write } from "@fly/ui";
import type { Card, Quad, Surface } from "@fly/ui";
import type { Entry } from "../../journal/store.ts";
import { printDate, printIcon, printSighting, printTitle } from "./album-model.ts";
import { STRINGS } from "../strings.ts";
import { isPlaceId, placeInfo } from "../../places/catalog.ts";

export class AlbumPrint extends Widget {
  readonly #shadow: Scrim;
  readonly #target: Target;
  readonly #style: "thumbnail" | "detail" | "preview";
  #card: Card | null = null;
  #entry: Entry | undefined;
  #image: HTMLImageElement | null = null;
  #request = 0;

  constructor(surface: Surface, id: string, parent: Quad, style: "thumbnail" | "detail" | "preview" = "thumbnail") {
    super(surface, id, parent);
    this.#style = style;
    this.semanticVisible = () => this.#entry !== undefined;
    this.#shadow = this.layer.add(new Scrim(0.13, 0.27, 0.38, 0.19), this.root);
    this.#shadow.visible = false;
    this.#shadow.feather = 2;
    this.#target = this.layer.add(new Target(), this.root).is(KIT_HIT, 0, 0, id);
    this.#target.owner = surface.owner;
  }

  get #detail() { return this.#style === "detail"; }

  get entry() { return this.#entry; }

  get ready() { return !!this.#image; }

  protected override describeContents() {
    const entry = this.#entry;
    if (!entry) return {};
    const score = entry.assessment?.score;
    const location = isPlaceId(entry.place) ? placeInfo(entry.place).name : entry.place;
    return {
      name: this.#style === "preview" ? STRINGS.photo.openPrint : printTitle(entry),
      kind: this.#detail ? "text" as const : "action" as const,
      description: [
        printDate(entry.at),
        location,
        score ? STRINGS.album.score(score.stars) : "",
        entry.size ? "" : STRINGS.album.noPicture,
      ].filter(Boolean).join(". "),
    };
  }

  show(entry: Entry | undefined, picture?: (entry: Entry) => Promise<string | null>) {
    if (entry === this.#entry) return;
    this.#entry = entry;
    this.#image = null;
    this.#shadow.visible = !!entry;
    const request = ++this.#request;
    if (!entry) {
      if (this.#card) this.layer.remove(this.#card);
      this.#card = null;
      return;
    }
    this.#card ??= this.card("print", 1, 1, (g, w, h) => this.#paint(g, w, h));
    this.#card.hittable = false;
    this.layout(this.root.w, this.root.h);
    this.#card.invalidate();
    if (!entry.size || !picture || typeof Image === "undefined") return;
    void picture(entry).then((url) => {
      if (!url || request !== this.#request) return;
      const image = new Image();
      image.onload = () => {
        if (request !== this.#request) return;
        this.#image = image;
        this.#card?.invalidate();
      };
      image.src = url;
    }).catch(() => {});
  }

  protected override lift() {
    if (this.#detail) this.root.motion().scale.to(1);
    else if (this.focused) this.root.motion().scale.to(1.025);
    else super.lift();
  }

  protected layout(w: number, h: number) {
    this.ringRadius = this.#detail ? 10 : 8;
    this.ringInset = this.#detail ? 5 : 2;
    this.#shadow.place(-1, 2, w + 2, h + 2).radius = this.ringRadius;
    this.#target.place(0, 0, w, h);
    if (!this.#card || w <= 0 || h <= 0) return;
    this.resize(this.#card, w, h);
    this.#card.place(0, 0, w, h);
  }

  #paint(g: CanvasRenderingContext2D, w: number, h: number) {
    const entry = this.#entry;
    if (!entry) return;
    const paper = g.createLinearGradient(0, 0, 0, h);
    paper.addColorStop(0, "#ffffff");
    paper.addColorStop(1, "#f7fafb");
    roundedRect(g, 0, 0, w, h, this.ringRadius);
    g.fillStyle = paper;
    g.fill();
    const rim = this.#detail ? 9 : 6;
    const caption = this.#detail ? rim : 27;
    const pw = Math.max(1, w - 2 * rim);
    const ph = Math.max(1, h - rim - caption);
    const bg = g.createLinearGradient(0, rim, 0, rim + ph);
    bg.addColorStop(0, "#d2e8ed");
    bg.addColorStop(1, "#ecf5f7");
    roundedRect(g, rim, rim, pw, ph, 3);
    g.fillStyle = bg;
    g.fill();
    if (this.#image) {
      const image = this.#image;
      const scale = this.#style !== "thumbnail" ? Math.min(pw / image.width, ph / image.height) : Math.max(pw / image.width, ph / image.height);
      const iw = image.width * scale;
      const ih = image.height * scale;
      g.save();
      g.clip();
      g.drawImage(image, rim + (pw - iw) / 2, rim + (ph - ih) / 2, iw, ih);
      g.restore();
    } else {
      const d = Math.min(this.#detail ? 84 : 40, pw * 0.55, ph * 0.66);
      iconAt(g, printIcon(entry), d, (w - d) / 2, rim + (ph - d) / 2);
    }
    if (this.#detail) return;
    const y = h - caption / 2;
    const stars = entry.assessment?.score.stars ?? 0;
    if (!stars) iconAt(g, printIcon(entry), 20, rim + 2, y - 10);
    for (let i = 0; i < stars; i++) iconAt(g, "star", 16, rim + 1 + 14 * i, y - 8);
    if (this.#style === "preview") {
      iconAt(g, "home-album", 19, w - rim - 20, y - 9);
      return;
    }
    const date = printDate(entry.at);
    write(g, date, w - rim - 3, y, { size: TYPE.min, align: "right", ink: "soft", width: w - 22 - Math.max(20, 14 * stars) });
    if (entry.kind !== "photo") {
      const titleRoom = w - 45 - measure(g, date, TYPE.min);
      if (titleRoom >= 48) write(g, printSighting(entry)?.name ?? entry.label, rim + 26, y, { size: TYPE.min, width: titleRoom });
    }
  }
}

function iconAt(g: CanvasRenderingContext2D, id: Parameters<typeof drawIcon>[1], size: number, x: number, y: number) {
  g.save();
  g.translate(x, y);
  drawIcon(g, id, size);
  g.restore();
}
