// The frame: how many pixels the game renders, the shape of the screen they
// are shown on, and the units its menus and hints are laid out in.
//
// On the Apple TV it is what it has always been: 640×480, laid out for 16:9,
// the picture squeezed into the 4:3 buffer and stretched back out by the
// host, as a widescreen console game of the mid-2000s did. Elsewhere the
// frame takes the screen's shape with twice the pixels. The world can use
// fewer as the device warms or falls behind, without moving the UI, changing
// the camera's projection or resizing the frame read by the touch loupe.

import { SAFE_AREA_PROPERTY, UI_COMPOSITE_PROPERTY, UI_PREFERENCES_EVENT, UI_PREFERENCES_PROPERTY } from "@fly/contracts";
import type { PlatformUiPreferences, SafeArea, UiComposite } from "@fly/contracts";
import { uiPreferences } from "@fly/ui";

/** The Apple TV's frame, and the shape of the screen it is shown on. */
export const TV_WIDTH = 640;
export const TV_HEIGHT = 480;
export const TV_ASPECT = 16 / 9;
/**
 * How the camera follows a screen narrower than the TV's: the share of the
 * extra height kept as field of view. 1 would keep the TV's width in the
 * picture (the fly as small across as on the TV, with a great deal of sky
 * and table); 0.5 would keep the fly as many pixels long (and on a phone held
 * upright, too big to turn round in). Shots of the whole table keep its
 * width: it must fit.
 */
export const NARROW_KEEP = 0.7;

/** A vertical field of view (degrees), framed for the TV's 16:9, on a screen of this shape. */
export function fieldOfView(fov: number, aspect: number, keep = NARROW_KEEP): number {
  if (aspect >= TV_ASPECT) return fov;
  const t = Math.tan((fov * Math.PI) / 360) * Math.pow(TV_ASPECT / aspect, keep);
  return (Math.atan(t) * 360) / Math.PI;
}
/** The full world picture on iPhone, iPad and the web, before rounding. */
export const PIXEL_BUDGET = 2 * TV_WIDTH * TV_HEIGHT;
/** The TV's overlays are laid out in these units: 16:9, as wide as the screen looks. */
export const TV_DESIGN_WIDTH = 854;
export const TV_DESIGN_HEIGHT = 480;
/** Elsewhere a design unit is the screen's shorter side over this many, and never smaller than a CSS pixel (a mouse's) or 1.25 (a finger's). */
export const DESIGN_SHORT = 480;
export const UNIT_FINE = 1;
export const UNIT_COARSE = 1.25;
/** The widest and tallest shapes the frame follows; past them the picture is stretched. */
const ASPECT_RANGE = [1 / 4, 4] as const;

export type Insets = { top: number; right: number; bottom: number; left: number };
const NO_INSETS: Insets = { top: 0, right: 0, bottom: 0, left: 0 };

export type Frame = {
  /** The buffer the game renders, pixels. */
  width: number;
  height: number;
  /** The shape it is shown at, width over height. */
  aspect: number;
  /** The screen in design units, the overlays' coordinates. */
  design: { width: number; height: number };
  /** What notches, home indicators and rounded corners cover, design units in from each edge. */
  safe: Insets;
  /** Played with fingers: targets sized for them. */
  coarse: boolean;
  /** CSS pixels per design unit. */
  unit: number;
};

/**
 * A television may cut its picture's edges, so the Apple TV keeps text and
 * controls inside its title-safe area: 60 of 1080 lines in from the top and
 * bottom and 80 of 1920 columns in from the sides, as tvOS's own safe area
 * has it. Design units.
 */
export const TV_TITLE_SAFE: Insets = Object.freeze({
  top: (60 / 1080) * TV_DESIGN_HEIGHT,
  right: (80 / 1920) * TV_DESIGN_WIDTH,
  bottom: (60 / 1080) * TV_DESIGN_HEIGHT,
  left: (80 / 1920) * TV_DESIGN_WIDTH,
});

/** The Apple TV's frame. */
export const TV_FRAME: Frame = Object.freeze({
  width: TV_WIDTH,
  height: TV_HEIGHT,
  aspect: TV_ASPECT,
  design: Object.freeze({ width: TV_DESIGN_WIDTH, height: TV_DESIGN_HEIGHT }),
  safe: TV_TITLE_SAFE,
  coarse: false,
  unit: 1080 / TV_DESIGN_HEIGHT,
}) as Frame;

/** The frame for a screen `width` × `height` CSS pixels, with what its safe area leaves out (CSS pixels). */
export function frameFor(width: number, height: number, insets: Insets = NO_INSETS, coarse = false): Frame {
  const w = Math.max(1, width);
  const h = Math.max(1, height);
  const aspect = Math.min(ASPECT_RANGE[1], Math.max(ASPECT_RANGE[0], w / h));
  const across = Math.max(2, Math.round(Math.sqrt(PIXEL_BUDGET * aspect)));
  // Rounding each axis once keeps the very same pixels when a phone turns.
  const down = Math.max(2, Math.round(Math.sqrt(PIXEL_BUDGET / aspect)));
  const unit = Math.max(coarse ? UNIT_COARSE : UNIT_FINE, Math.min(w, h) / DESIGN_SHORT);
  const inset = (n: number) => Math.max(0, Number.isFinite(n) ? n : 0) / unit;
  return {
    width: across,
    height: down,
    aspect: w / h,
    design: { width: w / unit, height: h / unit },
    safe: { top: inset(insets.top), right: inset(insets.right), bottom: inset(insets.bottom), left: inset(insets.left) },
    coarse,
    unit,
  };
}

/** Frame pixels per design unit, across and down. */
export const pixelsPerUnit = (frame: Frame, pixels: Pixels = frame) => ({ x: pixels.width / frame.design.width, y: pixels.height / frame.design.height });

/** The chosen divisor for the world alone. The UI keeps its own resolution. */
export const PIXEL_SIZES = { classic: 1, chunky: 2, chunkier: 3 } as const;
export type PixelSize = keyof typeof PIXEL_SIZES;

/** The world pass, capped by both the chosen pixel size and the device's linear scale. */
export function worldSize(frame: Frame, pixels: PixelSize, scale = 1, out: Pixels = { width: 0, height: 0 }): Pixels {
  const divisor = PIXEL_SIZES[pixels];
  if (frame === TV_FRAME || scale >= 1 / divisor) {
    out.width = Math.ceil(frame.width / divisor);
    out.height = Math.ceil(frame.height / divisor);
  } else {
    out.width = Math.max(1, Math.round(frame.width * scale));
    out.height = Math.max(1, Math.round(frame.height * scale));
  }
  return out;
}

/** The world can recover several levels at once when cheaper pictures didn't help the brain. */
export class WorldViewport implements Pixels {
  width = TV_WIDTH;
  height = TV_HEIGHT;
  #pixels: PixelSize = "classic";
  #scale = 1;
  #goal = 1;
  #drawn = false;

  set(frame: Frame, pixels: PixelSize, scale = 1) {
    this.#pixels = pixels;
    this.#goal = Math.min(1 / PIXEL_SIZES[pixels], frame === TV_FRAME ? 1 : scale);
    // Start at the saved quality. During a rotation or keyboard resize,
    // carry the current scale over to the new frame without jumping ahead.
    if (!this.#drawn || frame === TV_FRAME) this.#scale = this.#goal;
    this.#fit(frame);
  }

  advance(frame: Frame) {
    this.#drawn = true;
    if (this.#scale === this.#goal) return;
    // At most 4% each way per picture, including at low frame rates. Derive
    // both axes from one scale so rounding doesn't accumulate as a stretch.
    this.#scale = Math.max(this.#scale * 0.96, Math.min(this.#scale * 1.04, this.#goal));
    this.#fit(frame);
  }

  #fit(frame: Frame) {
    // Enforcing a new coarse mode before we reach it would skip the transition.
    worldSize(frame, this.#scale === this.#goal ? this.#pixels : "classic", this.#scale, this);
  }
}

/** The menus and HUD are drawn at the screen's own pixels, at most this many to a CSS pixel and this many in all, past which a phone or a 4K monitor fills more than it shows. */
export const UI_MAX_RATIO = 2;
export const UI_MAX_PIXELS = 2560 * 1600;

export type Pixels = { width: number; height: number };

/**
 * The pixels the UI is composited at, for a window `width` × `height` CSS
 * pixels at `ratio` device pixels each. Always leave room for the full frame,
 * even at a lower world quality, so captures and layout never have to follow it.
 */
export function uiPixelsFor(frame: Frame, width: number, height: number, ratio: number): Pixels {
  const w = Math.max(1, width);
  const h = Math.max(1, height);
  const r = Math.min(Math.max(1, Number.isFinite(ratio) ? ratio : 1), UI_MAX_RATIO, Math.sqrt(UI_MAX_PIXELS / (w * h)));
  const across = Math.round(w * r);
  const down = Math.round(h * r);
  if (across <= frame.width || down <= frame.height) return { width: frame.width, height: frame.height };
  return { width: across, height: down };
}

/** The card atlas's pages for a screen of these pixels: a power of two each way that holds a card the screen's size, at least 2048×1024 (the TV's), at most 4096 (every GPU's texture limit or more). */
export function uiPageSize(pixels: Pixels): Pixels {
  const fit = (n: number, least: number) => Math.min(4096, Math.max(least, 2 ** Math.ceil(Math.log2(Math.max(1, n + 2)))));
  return { width: fit(pixels.width, 2048), height: fit(pixels.height, 1024) };
}

/** The Apple TV host's UI composite (contracts' UiComposite), if it has one. */
export function uiComposite(): UiComposite | undefined {
  return (globalThis as Record<string, unknown>)[UI_COMPOSITE_PROPERTY] as UiComposite | undefined;
}

/** Two frames the same, so nothing needs laying out again. */
export function sameFrame(a: Frame, b: Frame) {
  const near = (x: number, y: number) => Math.abs(x - y) < 1e-6;
  return (
    a.width === b.width &&
    a.height === b.height &&
    near(a.aspect, b.aspect) &&
    near(a.design.width, b.design.width) &&
    near(a.design.height, b.design.height) &&
    near(a.safe.top, b.safe.top) &&
    near(a.safe.right, b.safe.right) &&
    near(a.safe.bottom, b.safe.bottom) &&
    near(a.safe.left, b.safe.left) &&
    a.coarse === b.coarse
  );
}

/**
 * With a keyboard: what of the window's bottom a phone's on-screen keyboard
 * covers, CSS pixels. Safari on a phone, and the iPhone and iPad app's web
 * view, leave the window its size when the keyboard comes up and shrink only
 * the visual viewport, so a field being typed into low on the screen would
 * be under the keyboard unless the menus are laid out above it. A page
 * zoomed in by a pinch has a smaller visual viewport too, with no keyboard.
 */
export function keyboardInset(windowHeight: number, view: { offsetTop: number; height: number; scale: number } | null | undefined): number {
  if (!view || view.scale > 1.01) return 0;
  const covered = windowHeight - view.offsetTop - view.height;
  return covered >= 1 ? covered : 0;
}

/**
 * The screen the game is shown on. On the Apple TV it never changes. In a
 * browser the canvas fills the window (its CSS does that) and the frame
 * follows the window's shape; the safe area comes from the native host, if it
 * says (`SAFE_AREA_PROPERTY`), else from CSS `env(safe-area-inset-*)`, and
 * reaches up over a phone's keyboard while it is up (`keyboardInset`).
 * Resizing is noticed at once but applied at the start of the next frame, so
 * a window being dragged is laid out once a frame, and never half-drawn.
 */
export class Display {
  frame: Frame;
  /** The pixels the UI is composited at (`uiPixelsFor`; the TV host's composite there). */
  pixels: Pixels;
  /** Counts the frame's (or the pixels') changes, for the parts that follow it. */
  version = 0;
  #dirty = false;
  #probe: HTMLElement | null = null;
  #read: (() => Frame) | null = null;
  #ratio = 1;
  #reflow = false;

  constructor(tv: boolean) {
    this.frame = TV_FRAME;
    const composite = tv ? uiComposite() : undefined;
    this.pixels = composite ? { width: composite.width, height: composite.height } : { width: TV_FRAME.width, height: TV_FRAME.height };
    if (typeof document === "undefined" || typeof window === "undefined") return;
    const motion = !tv && typeof matchMedia === "function" ? matchMedia("(prefers-reduced-motion: reduce)") : null;
    const preferences = () => {
      const host = (globalThis as Record<string, unknown>)[UI_PREFERENCES_PROPERTY] as PlatformUiPreferences | undefined;
      uiPreferences.reduceMotion = host?.reduceMotion ?? motion?.matches ?? false;
      const requested = host?.textScale ?? (tv ? 1 : parseFloat(getComputedStyle(document.documentElement).fontSize) / 16);
      // The canvas can wrap and truncate labels but has fixed-height rows and a finite safe area.
      const scale = Math.min(1.2, Math.max(1, Number.isFinite(requested) ? requested : 1));
      if (scale === uiPreferences.textScale) return;
      uiPreferences.textScale = scale;
      this.#reflow = true;
    };
    window.addEventListener(UI_PREFERENCES_EVENT, preferences);
    motion?.addEventListener("change", preferences);
    preferences();
    this.#reflow = false;
    if (tv) return;
    const probe = document.createElement("div");
    // The rem catches browser text preferences and the padding reads the CSS environment's insets.
    probe.style.cssText = "position:fixed;left:0;top:0;width:1rem;height:0;visibility:hidden;pointer-events:none;padding:env(safe-area-inset-top) env(safe-area-inset-right) env(safe-area-inset-bottom) env(safe-area-inset-left)";
    document.body.appendChild(probe);
    if (typeof ResizeObserver === "function") new ResizeObserver(preferences).observe(probe);
    this.#probe = probe;
    const coarse = typeof matchMedia === "function" && matchMedia("(pointer: coarse)").matches;
    this.#read = () => frameFor(window.innerWidth, window.innerHeight, this.#insets(), coarse);
    this.frame = this.#read();
    this.#ratio = window.devicePixelRatio || 1;
    this.pixels = this.#pixels();
    const mark = () => {
      this.#dirty = true;
    };
    window.addEventListener("resize", mark);
    window.addEventListener("orientationchange", mark);
    window.visualViewport?.addEventListener("resize", mark);
  }

  #insets(): Insets {
    const safe = this.#safeArea();
    const keyboard = keyboardInset(window.innerHeight, window.visualViewport);
    return keyboard > safe.bottom ? { ...safe, bottom: keyboard } : safe;
  }

  #safeArea(): Insets {
    const host = (window as unknown as Record<string, unknown>)[SAFE_AREA_PROPERTY] as Partial<SafeArea> | undefined;
    if (host && typeof host === "object") return { top: host.top ?? 0, right: host.right ?? 0, bottom: host.bottom ?? 0, left: host.left ?? 0 };
    const style = this.#probe ? getComputedStyle(this.#probe) : null;
    if (!style) return NO_INSETS;
    return { top: parseFloat(style.paddingTop) || 0, right: parseFloat(style.paddingRight) || 0, bottom: parseFloat(style.paddingBottom) || 0, left: parseFloat(style.paddingLeft) || 0 };
  }

  #pixels(): Pixels {
    return uiPixelsFor(this.frame, window.innerWidth, window.innerHeight, this.#ratio);
  }

  /** Once a frame: true when the screen's shape, density or type scale has changed. */
  update(): boolean {
    const reflow = this.#reflow;
    this.#reflow = false;
    if (!this.#read) {
      if (reflow) this.version++;
      return reflow;
    }
    // No event says the ratio changed everywhere it can: it is one number to look at.
    const ratio = window.devicePixelRatio || 1;
    if (!reflow && !this.#dirty && ratio === this.#ratio) return false;
    this.#dirty = false;
    this.#ratio = ratio;
    const next = this.#read();
    const same = sameFrame(next, this.frame);
    if (!same) this.frame = next;
    const pixels = this.#pixels();
    if (!reflow && same && pixels.width === this.pixels.width && pixels.height === this.pixels.height) return false;
    this.pixels = pixels;
    this.version++;
    return true;
  }
}
