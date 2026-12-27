// Widgets from the original kit share the instrument's daylight palette.
// Sizes and motion use design units and seconds throughout.
import { instrumentFont, instrumentTheme } from "../instrument.ts";

/** Colours as [r, g, b] from 0 to 1, for the shader's tint, and as CSS, for the 2D kit. */
export type Rgb = readonly [number, number, number];

const css = ([r, g, b]: Rgb, a = 1) => `rgba(${Math.round(r * 255)}, ${Math.round(g * 255)}, ${Math.round(b * 255)}, ${a})`;

const theme = instrumentTheme(false);
function rgb(hex: string): Rgb {
  const n = Number.parseInt(hex.slice(1), 16);
  return [(n >> 16) / 255, ((n >> 8) & 255) / 255, (n & 255) / 255];
}

/** The old widget names still occur in the screens that use them. All faces are opaque. */
export const GLASS = {
  housing: rgb(theme.housing),
  body: rgb(theme.cap),
  jelly: rgb(theme.ink),
  chosen: rgb(theme.ink),
} as const;

export const COLOR = {
  ink: theme.ink,
  inkSoft: theme.soft,
  onJelly: theme.cap,
  aqua: theme.soft,
  aquaDeep: theme.ink,
  rim: css(GLASS.jelly, 0.3),
  hairline: css(GLASS.jelly, 0.12),
  paper: theme.cap,
  paperShade: theme.housing,
  muted: "#B2AEA4",
  mutedInk: theme.soft,
  /** Needs (hunger, thirst, crop, sleep), each its own hue. */
  hunger: "#f29a38",
  thirst: "#3aa4e8",
  crop: "#9b7be0",
  sleep: "#5767c8",
  /** Rewards. */
  gold: "#f6c445",
  goldDeep: "#c98a12",
} as const;

/** What dims the world behind a dialog or Home, which keeps moving underneath. */
export const DIM = { color: GLASS.jelly, opacity: 0.5, ring: 0.18 } as const;

/** Chapters' colours: the notebook's tabs and the entries in them. */
export const CHAPTER_COLOR = {
  meals: "#f29a38",
  feet: "#6cbf4a",
  air: "#4fb3e8",
  resting: "#7d7fd8",
  weather: "#5ab6b0",
  hand: "#e57f9f",
  together: "#d7a33a",
  places: "#3f9fd6",
  memories: "#a77ad8",
} as const;

/** Type sizes. Nothing is smaller than `min` (about 31 pixels on a 1080p TV); most labels 18 to 22; titles 28 to 34. */
export const TYPE = {
  min: 14,
  caption: 16,
  label: 18,
  body: 20,
  emphasis: 22,
  heading: 28,
  title: 34,
} as const;
export type TypeSize = keyof typeof TYPE;

/** Legacy callers sometimes ask for regular or bold. Measure with the exact weight we draw. */
export const typeface = (size: number, weight = size >= TYPE.emphasis ? 600 : 500) =>
  instrumentFont(size, weight >= 600 ? 600 : 500);

/** Spacing: generous on a television, never cramped on a phone. */
export const SPACE = { xs: 4, sm: 8, md: 12, lg: 16, xl: 24, xxl: 32 } as const;

/** Inner corners follow the housing inset. */
export const RADIUS = { chip: 8, control: 8, tile: 12, panel: 16, sheet: 16 } as const;

/** Sizes of the things a finger or the remote lands on. */
export const SIZE = {
  /** The smallest target a finger gets: 44 CSS pixels at the phone's density (1.25 CSS px a unit). */
  target: 36,
  /** A pill button's height. */
  pill: 44,
  /** A list row's height. */
  row: 52,
  /** An icon bubble's diameter, and its icon. */
  bubble: 64,
  bubbleIcon: 40,
  /** A tile's side, its icon, and the label pill under it. */
  tile: 112,
  tileIcon: 64,
  labelPill: 30,
} as const;

/** How long things take (seconds), and how springy. */
export const MOTION = {
  /** A tile growing into its screen, and back. */
  grow: 0.45,
  /** A card rising from below. */
  rise: 0.4,
  /** Fades: a scrim, a label pill. */
  fade: 0.22,
  /** Hover and focus lift. */
  lift: 0.26,
  /** The focus ring's glide. */
  glide: 0.28,
  /** A toast or print's stay on screen. */
  linger: 2.6,
  /** A selection or a press springs: response, damping. */
  spring: { response: 0.32, damping: 0.55 },
  /** Calm settling, no bounce. */
  settle: { response: 0.4, damping: 1 },
  /** A landing (a stamp, a print): a firmer bounce. */
  land: { response: 0.38, damping: 0.42 },
} as const;

/** How much bigger a thing gets under a pointer or with focus. */
export const LIFT = { hover: 1.05, focus: 1.06, up: 4, press: -2.5 } as const;

export const cssOf = css;
