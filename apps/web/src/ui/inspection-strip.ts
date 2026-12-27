import { Scrim, instrumentTheme } from "@fly/ui";
import type { AtlasImage, Sprite, Surface } from "@fly/ui";
import type { Frame } from "../display.ts";
import type { Rect } from "./layout.ts";
import { chevron, lettering, tint } from "./shell/plate.ts";

const theme = instrumentTheme(true);
const button = (): Rect => ({ x: 0, y: 0, w: 48, h: 48 });

/** Keep the live Trace where it was. Only the hand's row changes jobs. */
export class InspectionStrip {
  readonly previous = button();
  readonly next = button();
  readonly back = button();
  readonly label = button();
  readonly #plate = new Scrim(0, 0, 0, 1);
  readonly #hint: Sprite;
  readonly #overview: AtlasImage;
  readonly #inside: AtlasImage;
  readonly #buttons: Sprite[];

  constructor(surface: Surface) {
    const { layer } = surface.kit;
    const plate = layer.add(this.#plate, surface.content);
    tint(plate, theme.housing);
    plate.radius = 15;
    plate.visible = false;
    const arrow = (direction: number) => layer.icon("focus:" + direction, 48, 48, (g, w, h) => {
      chevron(g, w / 2, h / 2, direction, theme.ink, 7);
    });
    const back = (name: string) => layer.icon("focus:" + name, 124, 44, (g, w, h) => {
      chevron(g, 13, h / 2, -1, theme.ink, 6);
      lettering(g, name, 26, h / 2, w - 28, theme.ink, 17, 500, "left");
    });
    this.#overview = back("Overview");
    this.#inside = back("Inside");
    this.#buttons = [layer.sprite(arrow(-1), plate), layer.sprite(arrow(1), plate), layer.sprite(this.#inside, surface.content)];
    this.#buttons[2].visible = false;
    this.#hint = layer.sprite(layer.icon("focus:hint", 200, 42, (g, w, h) => {
      lettering(g, "Choose a structure", w / 2, h / 2, w, theme.ink, 18, 500);
    }), plate);
  }

  layout(frame: Frame, box: Rect, top: number) {
    const { x, y, w, h } = box;
    const cy = top + (y + h - top - 4) / 2;
    this.#plate.place(x, y, w, h);
    Object.assign(this.previous, { x, y: cy - 24 });
    Object.assign(this.next, { x: x + w - 48, y: cy - 24 });
    Object.assign(this.back, { x: frame.safe.left + 8, y: frame.safe.top + 6, w: 124, h: 44 });
    Object.assign(this.label, { x: x + 46, y: cy - 24, w: w - 92 });
    this.#buttons[0].place(0, cy - y - 24, 48, 48);
    this.#buttons[1].place(w - 48, cy - y - 24, 48, 48);
    this.#buttons[2].place(this.back.x, this.back.y, this.back.w, this.back.h);
    const wHint = Math.min(this.label.w, this.#hint.image.w);
    this.#hint.place((w - wHint) / 2, cy - y - 21, wHint, 42);
  }

  hit(x: number, y: number) {
    const inside = (r: Rect) => x >= r.x && y >= r.y && x < r.x + r.w && y < r.y + r.h;
    return inside(this.previous) ? 0 : inside(this.next) ? 1 : inside(this.back) ? 2 : -1;
  }

  update(visible: boolean, part: number, pinned: boolean, pressed: number) {
    this.#plate.visible = this.#buttons[2].visible = visible;
    if (!visible) return;
    this.#hint.visible = part < 0;
    this.#buttons[2].image = pinned ? this.#overview : this.#inside;
    for (let i = 0; i < this.#buttons.length; i++) this.#buttons[i].opacity = i === pressed ? 0.55 : 1;
  }
}
