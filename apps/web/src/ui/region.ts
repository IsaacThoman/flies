import { STRUCTURES } from "../nerves/structures.ts";
import type { Rect } from "./layout.ts";
import { Scrim, instrumentFont, instrumentTheme, uiPreferences } from "@fly/ui";
import type { AtlasImage, Sprite, Surface } from "@fly/ui";
import type { Frame } from "../display.ts";
import { BENCH_SPLIT } from "../nerves/panel.ts";
import { rgb, tint } from "../why/ink.ts";
import { lettering, wrapLines } from "./shell/plate.ts";

const PAD = 8;
function palette(night: boolean) {
  const theme = instrumentTheme(night);
  return { housing: rgb(theme.housing), ink: rgb(theme.ink) };
}
const DAY = palette(false), NIGHT = palette(true);

/** A single label for the region under a resting finger. Only the digits
 * change during the hold, independently of the much faster tactile pulses. */
export class RegionReadout {
  readonly #surface: Surface;
  readonly #back = new Scrim(0, 0, 0, 1);
  readonly #words: Sprite;
  readonly #glyphs: AtlasImage[] = [];
  readonly #digits: Sprite[] = [];
  #lines: string[] = [];
  #row = 0;
  #cell = 0;
  #part = -1;
  #dock: Rect | undefined;
  #corner = { x: 0, y: 0, w: 0, scale: 1 };
  #source = "";
  #inset = 0;
  #measured = false;
  #wait = 0;
  #palette: ReturnType<typeof palette> | null = null;

  constructor(surface: Surface) {
    this.#surface = surface;
    const { layer } = surface.kit;
    const back = layer.add(this.#back, surface.content);
    back.visible = false;
    back.radius = PAD;
    back.originX = back.originY = 0;
    const words = layer.icon("region:label", 1, 1, (g, w) => {
      const lines = this.#lines;
      if (!lines.length) return;
      const dock = this.#dock;
      for (let i = 0; i < lines.length; i++) {
        lettering(g, lines[i], dock ? w / 2 : 0, (i + 0.5) * this.#row, w, "#fff", 18, 600, dock ? "center" : "left");
      }
      const y = lines.length * this.#row + this.#glyphs[0].h / 2;
      if (dock) g.globalAlpha = 0.77;
      if (this.#measured) {
        lettering(g, this.#source, this.#inset, y, w - 2 * this.#inset - 7 * this.#cell, "#fff", 16, 500, "left");
        lettering(g, "Hz", w - this.#inset, y, 2 * this.#cell, "#fff", 17, 500, "right", true);
      } else lettering(g, "Anatomy only", w / 2, y, w, "#fff", 16);
      if (dock) g.globalAlpha = 1;
    });
    this.#words = layer.sprite(words, back);
    this.#words.silhouette = true;
    for (const char of "0123456789.") {
      this.#glyphs.push(layer.icon("region:" + char, 12, 26, (g, w, h) => {
        g.font = instrumentFont(20, 500, true);
        g.fillStyle = "#fff";
        g.textAlign = "center";
        g.textBaseline = "middle";
        g.fillText(char, w / 2, h / 2);
      }));
    }
    for (let i = 0; i < 4; i++) {
      const digit = layer.sprite(this.#glyphs[0], back);
      digit.silhouette = true;
      this.#digits.push(digit);
    }
  }

  layout(frame: Frame, faderLeft: number, bench: boolean) {
    const { safe, design } = frame;
    const x = safe.left + PAD;
    const right = Math.min(faderLeft, design.width - safe.right, bench ? design.width * BENCH_SPLIT : Infinity);
    const room = Math.max(0, right - PAD - x);
    const scale = uiPreferences.textScale;
    const w = Math.max(188 * scale, Math.min(216 * scale, room - 2 * PAD));
    Object.assign(this.#corner, { x, y: safe.top + PAD, w: w + 2 * PAD, scale: Math.min(1, room / (w + 2 * PAD)) });
    this.#row = Math.ceil(22 * scale);
    this.#cell = 12 * scale;
    const { atlas } = this.#surface.kit.layer;
    for (const glyph of this.#glyphs) atlas.resize(glyph, Math.ceil(this.#cell), Math.ceil(26 * scale));
    if (this.#part >= 0) this.#label(this.#part);
  }

  #label(part: number) {
    this.#part = part;
    const { g, layer } = this.#surface.kit;
    const s = STRUCTURES[part], dock = this.#dock, corner = this.#corner;
    this.#source = s.pool || (dock ? "" : "Average");
    const scale = this.#back.scale = dock ? Math.min(1, dock.h / (this.#row + this.#glyphs[0].h)) : corner.scale;
    const pad = dock ? 0 : PAD;
    const w = dock ? dock.w / scale : corner.w - 2 * pad;
    g.font = instrumentFont(16, 500);
    const span = this.#source ? g.measureText(this.#source).width + 7 * this.#cell : 5.5 * this.#cell;
    this.#inset = dock ? Math.max(0, (w - span) / 2) : 0;
    this.#back.place(dock ? dock.x : corner.x, dock ? dock.y : corner.y, w + 2 * pad, 0);
    const lines = this.#lines = dock ? [s.label] : wrapLines(g, s.label, w, 18, 600);
    const y = lines.length * this.#row;
    const glyph = this.#glyphs[0];
    const image = this.#words.image;
    // Reuse the same atlas space when moving between regions, including
    // shorter names after a long one. The digits never dirty this tile.
    layer.atlas.resize(image, w, Math.max(image.h, y + glyph.h));
    image.dirty = true;
    this.#words.place(pad, pad, w, image.h);
    this.#back.h = y + glyph.h + 2 * pad;
    for (let i = 0; i < this.#digits.length; i++) {
      this.#digits[i].place(pad + w - this.#inset - (6.5 - i) * this.#cell, pad + y, glyph.w, glyph.h);
      this.#digits[i].opacity = dock ? 0.77 : 1;
    }
  }

  update(dt: number, part: number, hz: number, night: boolean, dock?: Rect) {
    this.#wait = Math.max(0, this.#wait - dt);
    // Never lend a new region the previous one's rate between samples.
    const measured = hz >= 0 && hz < 9999.5;
    const changed = part !== this.#part || this.#dock !== dock || this.#measured !== measured;
    const sample = this.#wait < 1e-8 || (!!dock && changed);
    this.#back.visible = !!STRUCTURES[part] && (measured || hz === -1) && (sample || !changed);
    if (!this.#back.visible) return;
    const theme = night ? NIGHT : DAY;
    if (theme !== this.#palette) {
      this.#palette = theme;
      tint(this.#back, theme.housing);
      tint(this.#words, theme.ink);
      for (let i = 0; i < this.#digits.length; i++) tint(this.#digits[i], theme.ink);
    }
    if (!sample) return;
    this.#wait = 0.25;
    if (changed) {
      this.#dock = dock;
      this.#measured = measured;
      this.#label(part);
    }

    // Keep sub-Hz activity legible and the units fixed as the rate changes.
    if (!measured) {
      for (const digit of this.#digits) digit.visible = false;
      return;
    }
    const decimal = Math.round(hz * 10) < 1000;
    let value = Math.round(hz * (decimal ? 10 : 1));
    for (let i = 3; i >= 0; i--) {
      const digit = this.#digits[i];
      const dot = decimal && i === 2;
      digit.visible = value > 0 || i >= (decimal ? 1 : 3);
      digit.image = this.#glyphs[dot ? 10 : value % 10];
      if (!dot) value = Math.floor(value / 10);
    }
  }
}
