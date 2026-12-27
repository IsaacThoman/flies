import { Scrim, instrumentTheme } from "@fly/ui";
import type { AtlasImage, Sprite, Surface } from "@fly/ui";
import type { Frame } from "../display.ts";
import type { FocusTime } from "../nerves/focus-time.ts";
import type { Rect } from "./layout.ts";
import { chevron, lettering, tint } from "./shell/plate.ts";
import { playbackIcon } from "./trace.ts";

const theme = instrumentTheme(true);
const button = (): Rect => ({ x: 0, y: 0, w: 48, h: 48 });

export const FOCUS_KEYS = { previous: 0, next: 1, back: 2, playback: 3, speed: 4 } as const;

/** The Trace keeps its row. On touch and desktop its ends become time
 * controls, with the whole lower row still free for anatomy readings. */
export class InspectionStrip {
  readonly previous = button();
  readonly next = button();
  readonly back = button();
  readonly label = button();
  readonly playback = button();
  readonly speed = button();
  readonly trace = button();
  readonly #plate = new Scrim(0, 0, 0, 1);
  readonly #hint: Sprite;
  readonly #overview: AtlasImage;
  readonly #inside: AtlasImage;
  readonly #buttons: Sprite[];
  readonly #play: AtlasImage;
  readonly #pause: AtlasImage;
  readonly #normal: AtlasImage;
  readonly #quarter: AtlasImage;
  #timing = false;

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
    this.#play = playbackIcon(layer, false);
    this.#pause = playbackIcon(layer, true);
    const rate = (text: string) => layer.icon("focus:" + text, 48, 32, (g, w, h) => {
      lettering(g, text, w / 2, h / 2, w, theme.ink, 18, 600);
    });
    this.#normal = rate("1×");
    this.#quarter = rate("¼×");
    const playback = layer.sprite(this.#pause, plate);
    playback.silhouette = true;
    tint(playback, theme.ink);
    this.#buttons = [layer.sprite(arrow(-1), plate), layer.sprite(arrow(1), plate), layer.sprite(this.#inside, surface.content),
      playback, layer.sprite(this.#normal, plate)];
    this.#buttons[2].visible = false;
    this.#hint = layer.sprite(layer.icon("focus:hint", 200, 42, (g, w, h) => {
      lettering(g, "Choose a structure", w / 2, h / 2, w, theme.ink, 18, 500);
    }), plate);
  }

  layout(frame: Frame, box: Rect, top: number, trace: Rect, timing: boolean) {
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
    this.#timing = timing;
    const mid = trace.y + trace.h / 2;
    Object.assign(this.playback, { x, y: mid - 24 });
    Object.assign(this.speed, { x: x + w - 48, y: mid - 24 });
    Object.assign(this.trace, trace);
    if (timing) {
      this.trace.x = x + 48;
      this.trace.w = w - 96;
    }
    const play = this.#buttons[FOCUS_KEYS.playback], speed = this.#buttons[FOCUS_KEYS.speed];
    play.visible = speed.visible = timing;
    play.place(15, mid - y - 9, 18, 18);
    speed.place(w - 48, mid - y - 16, 48, 32);
    const wHint = Math.min(this.label.w, this.#hint.image.w);
    this.#hint.place((w - wHint) / 2, cy - y - 21, wHint, 42);
  }

  hit(x: number, y: number) {
    const inside = (r: Rect) => x >= r.x && y >= r.y && x < r.x + r.w && y < r.y + r.h;
    if (this.#timing && inside(this.playback)) return FOCUS_KEYS.playback;
    if (this.#timing && inside(this.speed)) return FOCUS_KEYS.speed;
    return inside(this.previous) ? FOCUS_KEYS.previous : inside(this.next) ? FOCUS_KEYS.next : inside(this.back) ? FOCUS_KEYS.back : -1;
  }

  update(visible: boolean, part: number, pinned: boolean, pressed: number, time: FocusTime) {
    this.#plate.visible = this.#buttons[2].visible = visible;
    if (!visible) return;
    this.#hint.visible = part < 0;
    this.#buttons[2].image = pinned ? this.#overview : this.#inside;
    this.#buttons[FOCUS_KEYS.playback].image = time.paused ? this.#play : this.#pause;
    this.#buttons[FOCUS_KEYS.speed].image = time.quarter ? this.#quarter : this.#normal;
    for (let i = 0; i < this.#buttons.length; i++) this.#buttons[i].opacity = i === pressed ? 0.55 : 1;
  }
}
