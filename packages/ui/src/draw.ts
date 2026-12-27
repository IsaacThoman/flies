// Immediate drawing for the loading and error screens. Reuse the same
// surfaces, text metrics and focus treatment as the retained controls.
import { instrumentTheme, paintKeycap } from "./instrument.ts";
import { typeface as font } from "./kit/tokens.ts";

type Ctx = CanvasRenderingContext2D;

export { font };
export const INK = instrumentTheme(false).ink;
export const TAU = Math.PI * 2;

export function roundedRect(g: Ctx, x: number, y: number, w: number, h: number, r: number) {
  const k = Math.max(0, Math.min(r, w / 2, h / 2));
  g.beginPath();
  g.moveTo(x + k, y);
  g.lineTo(x + w - k, y);
  g.arcTo(x + w, y, x + w, y + k, k);
  g.lineTo(x + w, y + h - k);
  g.arcTo(x + w, y + h, x + w - k, y + h, k);
  g.lineTo(x + k, y + h);
  g.arcTo(x, y + h, x, y + h - k, k);
  g.lineTo(x, y + k);
  g.arcTo(x, y, x + k, y, k);
  g.closePath();
}

export type PanelStyle = { tint?: "night"; alpha?: number; shadow?: boolean };

export function glassPanel(g: Ctx, x: number, y: number, w: number, h: number, r: number, style: PanelStyle = {}) {
  g.save();
  g.globalAlpha *= style.alpha ?? 1;
  if (style.shadow !== false) {
    roundedRect(g, x, y + 3, w, h, r);
    g.fillStyle = "rgba(0,0,0,0.18)";
    g.fill();
  }
  roundedRect(g, x, y, w, h, r);
  g.fillStyle = instrumentTheme(style.tint === "night").housing;
  g.fill();
  g.restore();
}

export type PillStyle = { focused?: boolean; disabled?: boolean; press?: number; size?: number };

export function pill(g: Ctx, x: number, y: number, w: number, h: number, label: string, style: PillStyle = {}) {
  g.save();
  if (style.disabled) g.globalAlpha *= 0.45;
  const top = y + (style.press ?? 0) * 2;
  paintKeycap(g, x, top, w, h, false, false, style.focused);
  text(g, label, x + w / 2, top + h / 2, {
    size: style.size ?? 22, weight: 600, align: "center", baseline: "middle",
  });
  g.restore();
}

export type TextStyle = {
  size: number;
  weight?: number;
  color?: string | CanvasGradient;
  align?: CanvasTextAlign;
  baseline?: CanvasTextBaseline;
  /** A stroke round the letters, for text over the busy world. */
  outline?: string;
  outlineWidth?: number;
};

export function text(g: Ctx, value: string, x: number, y: number, style: TextStyle) {
  g.font = font(style.size, style.weight);
  g.textAlign = style.align ?? "left";
  g.textBaseline = style.baseline ?? "alphabetic";
  if (style.outline) {
    g.lineJoin = "round";
    g.lineWidth = style.outlineWidth ?? Math.max(2, style.size * 0.18);
    g.strokeStyle = style.outline;
    g.strokeText(value, x, y);
  }
  g.fillStyle = style.color ?? INK;
  g.fillText(value, x, y);
}
