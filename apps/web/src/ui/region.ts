import { REGIONS } from "@fly/brain";
import { Scrim, instrumentFont, instrumentTheme, uiPreferences } from "@fly/ui";
import type { AtlasImage, Sprite, Surface } from "@fly/ui";
import type { Frame } from "../display.ts";
import { BENCH_SPLIT } from "../nerves/panel.ts";
import { rgb, tint } from "../why/ink.ts";
import { lettering, wrapLines } from "./shell/plate.ts";

const PAD = 8;
const NAMES = REGIONS.map(({ name, side }) => side === "left" || side === "right" ? name + ", " + side : name);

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
  #region = -1;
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
      for (let i = 0; i < lines.length; i++) lettering(g, lines[i], 0, (i + 0.5) * this.#row, w, "#fff", 18, 600, "left");
      const y = lines.length * this.#row + this.#glyphs[0].h / 2;
      lettering(g, "Average", 0, y, w - 7 * this.#cell, "#fff", 18, 500, "left");
      lettering(g, "Hz", w, y, 2 * this.#cell, "#fff", 20, 500, "right", true);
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
    const w = Math.max(156 * scale, Math.min(176 * scale, room - 2 * PAD));
    this.#back.place(x, safe.top + PAD, w + 2 * PAD, 0);
    this.#back.scale = Math.min(1, room / this.#back.w);
    this.#row = Math.ceil(22 * scale);
    this.#cell = 12 * scale;
    const { atlas } = this.#surface.kit.layer;
    for (const glyph of this.#glyphs) atlas.resize(glyph, Math.ceil(this.#cell), Math.ceil(26 * scale));
    if (this.#region >= 0) this.#label(this.#region);
  }

  #label(region: number) {
    this.#region = region;
    const { g, layer } = this.#surface.kit;
    const w = this.#back.w - 2 * PAD;
    const lines = this.#lines = wrapLines(g, NAMES[region], w, 18, 600);
    const y = lines.length * this.#row;
    const glyph = this.#glyphs[0];
    const image = this.#words.image;
    // Reuse the same atlas space when moving between regions, including
    // shorter names after a long one. The digits never dirty this tile.
    layer.atlas.resize(image, w, Math.max(image.h, y + glyph.h));
    image.dirty = true;
    this.#words.place(PAD, PAD, w, image.h);
    this.#back.h = y + glyph.h + 2 * PAD;
    for (let i = 0; i < this.#digits.length; i++) {
      this.#digits[i].place(PAD + w - (6.5 - i) * this.#cell, PAD + y, glyph.w, glyph.h);
    }
  }

  update(dt: number, region: number, hz: number, night: boolean) {
    this.#wait = Math.max(0, this.#wait - dt);
    // Never lend a new region the previous one's rate between samples.
    const sample = this.#wait < 1e-8;
    this.#back.visible = !!NAMES[region] && hz >= 0 && hz < 9999.5 && (sample || region === this.#region);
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
    if (region !== this.#region) this.#label(region);

    // Keep sub-Hz activity legible and the units fixed as the rate changes.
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
