// The look in numbers (docs/design.md, "Look"): one material, aqua for focus
// and the primary action, rounded type at a few sizes, a spacing scale, corner
// radii and the timings of motion. Every component reads these and nothing
// else, so the whole interface changes together.
//
// Sizes are design units: the screen is 480 of them tall, so on a 1080p
// television one is 2.25 pixels.

/** Colours as [r, g, b] from 0 to 1, for the shader's tint, and as CSS, for the 2D kit. */
export type Rgb = readonly [number, number, number];

const css = ([r, g, b]: Rgb, a = 1) => `rgba(${Math.round(r * 255)}, ${Math.round(g * 255)}, ${Math.round(b * 255)}, ${a})`;

/** The one material: frosted white glass, a soft gloss, a thin aqua rim. Colour is kept for meaning. */
export const GLASS = {
  /** The body, nearly white, so the world behind keeps its own colour. */
  body: [0.97, 0.99, 1] as Rgb,
  /** A glass that is the primary action: aqua jelly. */
  jelly: [0.27, 0.78, 0.9] as Rgb,
  /** Pressed or chosen: a paler aqua. */
  chosen: [0.8, 0.95, 0.98] as Rgb,
} as const;

export const COLOR = {
  /** Primary text. */
  ink: "#163a5c",
  /** Secondary text: a softer blue-grey. */
  inkSoft: "#5b7894",
  /** Text on aqua jelly. */
  onJelly: "#ffffff",
  aqua: "#38c6e0",
  aquaDeep: "#1590b4",
  /** The thin rim round every pane, and a hairline divider. */
  rim: "rgba(56, 198, 224, 0.55)",
  hairline: "rgba(22, 58, 92, 0.12)",
  /** What a pane's own drawing (a row, a page) is filled with. */
  paper: "#fbfdff",
  paperShade: "#eef5fa",
  /** Locked, unseen, unearned: greyed, never hidden. */
  muted: "#a9b8c6",
  mutedInk: "#8798a8",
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
export const DIM = { color: [0.02, 0.07, 0.14] as Rgb, opacity: 0.5, ring: 0.18 } as const;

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

/** Rounded and friendly: Nunito, which the game bundles (apps/web/src/ui/fonts.ts), with fallbacks for what it lacks. */
export const FACE = '"Nunito", "Arial Rounded MT Bold", "Varela Round", "Avenir Next", "Helvetica Neue", Arial, sans-serif';
export const typeface = (size: number, weight = 700) => `${weight} ${Math.round(size * 100) / 100}px ${FACE}`;

/** Spacing: generous on a television, never cramped on a phone. */
export const SPACE = { xs: 4, sm: 8, md: 12, lg: 16, xl: 24, xxl: 32 } as const;

/** Corner radii. A pill is half its height. */
export const RADIUS = { chip: 10, control: 14, tile: 20, panel: 24, sheet: 30 } as const;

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
export const LIFT = { hover: 1.05, focus: 1.08, press: -2.5 } as const;

export const cssOf = css;
