// Where things go on a screen of any shape. Each layout is worked out from
// the frame alone (its size in design units and its safe area), so it can be
// checked in Node at every shape; at the Apple TV's 854×480 each comes out
// where it always was. Rects are in design units.

import { TV_FRAME } from "../display.ts";
import type { Frame } from "../display.ts";

export type Rect = { x: number; y: number; w: number; h: number };

/** The part of the screen clear of notches, home indicators and rounded corners. */
export function safeRect(frame: Frame): Rect {
  const { width, height } = frame.design;
  const s = frame.safe;
  return { x: s.left, y: s.top, w: Math.max(1, width - s.left - s.right), h: Math.max(1, height - s.top - s.bottom) };
}

/** How far past a target's edge a finger still counts as on it. */
export const touchSlop = (frame: Frame) => (frame.coarse ? 8 : 0);

/** Play's HUD (ui/shell/hud.ts) and the room it leaves the pictures in the corners. */
export type HudLayout = {
  /** The middle of the safe area, across, and its width. */
  cx: number;
  width: number;
  /** The fly badge, top left; the Home button, top right (for a pointer). */
  badge: Rect;
  home: Rect;
  /** Where the top corners may start: under the badge on the left; on the right, under the Home button while a pointer shows it. And the lower of the two. */
  topLeft: number;
  topRight: number;
  topClear: number;
  /** What's in hand: the strip of kinds at the bottom (the bubble in its middle), the weather beside it, the hint of the button that opens the Ring on its other side, and where the kind's name shows under it. */
  hand: Rect;
  weather: Rect;
  hint: Rect;
  /** All of it together, hint to weather: what the pictures in the corners keep clear of at the bottom. */
  handZone: Rect;
  nameY: number;
  /** The picture through the fly's eyes: the panel, the scale of its dots (design units per radian of azimuth), the room over them for saying what it is, and how it says it: as on the TV, in two lines on a narrow screen, small on a short one. */
  picture: Rect;
  pictureScale: number;
  pictureHeading: number;
  pictureText: "full" | "wrapped" | "small";
  /** Frame stats: their right edge and baseline. */
  statsX: number;
  statsY: number;
};

const EDGE = 16;
const BADGE_H = 48;
const HOME = 52;
/** What's in hand: the bubble, the strip's height, the label pill under it, and the bubbles beside it. */
const BUBBLE = 64;
const HAND_H = BUBBLE + 10;
const NAME_ROOM = 30 + 8;
const SIDE = 48;
const HINT = 44;
/**
 * The picture through the fly's eyes, as the TV has it: the share of the
 * width its panel takes, its top and bottom as shares of the height, the
 * room round the dots (sides as a share of the width, heading and foot in
 * design units), and how much wider a radian of azimuth is drawn than one of
 * elevation.
 */
const PICTURE = { width: 0.84, top: 0.11, foot: 0.73, sides: 0.04, heading: 57.6, under: 24, stretch: (0.76 * 427) / (0.45 * 480), wrapsUnder: 480 };

export function hudLayout(frame: Frame, pointing = false): HudLayout {
  const a = safeRect(frame);
  const cx = a.x + a.w / 2;
  // A television's picture may be cut at its edges: there everything keeps inside the title-safe area (about 5% in).
  const ex = frame.coarse ? EDGE : Math.max(EDGE, a.w * 0.045);
  const ey = frame.coarse ? EDGE : Math.max(EDGE, a.h * 0.05);
  const left = a.x + ex;
  const top = a.y + ey;
  const right = a.x + a.w - ex;
  const bottom = a.y + a.h - ey;
  const badge = { x: left, y: top, w: Math.min(240, a.w - 2 * EDGE - HOME - EDGE), h: BADGE_H };
  const home = { x: right - HOME, y: top - 2, w: HOME, h: HOME };
  // The bubble and one kind either side, a little apart (the carousel shrinks the neighbours to about three quarters).
  const strip = Math.min(a.w - 2 * EDGE - 2 * (HINT + 12), BUBBLE * 2.9);
  const hy = bottom - HAND_H - NAME_ROOM;
  const hand = { x: cx - strip / 2, y: hy, w: strip, h: HAND_H };
  const weather = { x: cx + strip / 2 + 12, y: hy + (HAND_H - SIDE) / 2, w: SIDE, h: SIDE };
  const hint = { x: cx - strip / 2 - 12 - HINT, y: hy + (HAND_H - HINT) / 2, w: HINT, h: HINT };
  const topLeft = top + BADGE_H + 8;
  // The badge reaches into the right half on a narrow screen: the right corner keeps under it too.
  const underBadge = badge.x + badge.w > cx ? topLeft : a.y + 8;
  const topRight = Math.max(underBadge, pointing ? top + HOME + 8 : a.y + 8);
  const topClear = Math.max(topLeft, topRight);
  // The picture between the top row and what's in hand: as big as fits, keeping the dots' proportions.
  const ptop = Math.max(a.y + a.h * PICTURE.top, topClear);
  const room = { w: a.w * PICTURE.width, h: Math.min(a.y + a.h * PICTURE.foot, hy - 12) - ptop };
  const sides = a.w * PICTURE.sides;
  // Narrow, what it is says it in two lines; short, in small type.
  const pictureText = room.h < 220 ? "small" : room.w < PICTURE.wrapsUnder ? "wrapped" : "full";
  const heading = pictureText === "small" ? 38 : pictureText === "wrapped" ? PICTURE.heading + 13 : PICTURE.heading;
  const scale = Math.max(1, Math.min((room.w - 2 * sides) / (2 * Math.PI), ((room.h - heading - PICTURE.under) * PICTURE.stretch) / Math.PI));
  // Short, the panel is wider than its dots, for the line saying what they are.
  const pw = Math.max(2 * Math.PI * scale + 2 * sides, pictureText === "small" ? Math.min(room.w, 400) : 0);
  const ph = (Math.PI * scale) / PICTURE.stretch + heading + PICTURE.under;
  return {
    cx,
    width: a.w,
    badge,
    home,
    topLeft,
    topRight,
    topClear,
    hand,
    weather,
    hint,
    handZone: { x: hint.x, y: hy, w: weather.x + weather.w - hint.x, h: HAND_H },
    nameY: hy + HAND_H + 8,
    picture: { x: cx - pw / 2, y: ptop + (room.h - ph) / 2, w: pw, h: ph },
    pictureScale: scale,
    pictureHeading: heading,
    pictureText,
    statsX: a.x + a.w - 10,
    statsY: a.y + a.h - 10,
  };
}

/** Where the picture's dots go: the middle of their space, and design units per radian of azimuth and of elevation. */
export function pictureDots(hud: HudLayout) {
  const p = hud.picture;
  return {
    x: p.x + p.w / 2,
    y: p.y + hud.pictureHeading + (p.h - hud.pictureHeading - PICTURE.under) / 2,
    azimuth: hud.pictureScale,
    elevation: hud.pictureScale / PICTURE.stretch,
  };
}

/** A pane holding a menu: where it is, where its rows start, how they are sized, and how many show. */
export type MenuPanel = {
  panel: Rect;
  /** The heading's baseline and size, or none where there isn't room. */
  heading: { y: number; size: number } | null;
  list: { x: number; y: number; width: number; row: number; gap: number; compact: boolean; columns: number; scrollControls?: boolean };
  rows: number;
};

export type MenuPanelSpec = {
  /** How many items, and the most rows to show at once. */
  items: number;
  maxRows?: number;
  /** The pane's width and its rows' height on the TV. */
  width: number;
  row: number;
  heading: boolean;
  /** Space under the last row on the TV. */
  foot: number;
  /** Rows with a value beside their label (a choice, a slider): stacked when the pane is narrow. */
  values: boolean;
  /** Where it goes in the space it is given: centred, raised this much (the TV's panes sit a little above the middle). */
  raise: number;
  /** Two columns rather than scrolling, where one doesn't fit: for a list of actions short enough to show whole. */
  columns?: 2;
};

/** Fits a menu's pane into a space: the TV's size if it fits, else narrower and with tighter rows, scrolling what doesn't fit. */
export function fitMenu(space: Rect, spec: MenuPanelSpec): MenuPanel {
  const margin = 12;
  const width = Math.min(spec.width, space.w - 2 * margin);
  const narrow = width < spec.width;
  const pad = narrow ? 16 : 28;
  const listWidth = width - 2 * pad;
  const compact = spec.values && listWidth < 380;
  const want = Math.min(spec.items, spec.maxRows ?? spec.items);
  const room = space.h - 2 * margin;
  // From the TV's spacing to the tightest that still takes a finger.
  const tiers = [
    { row: compact ? 54 : spec.row, gap: compact ? 8 : 12, top: spec.heading ? 70 : 26, foot: spec.foot, heading: spec.heading ? { dy: 46, size: 28 } : null },
    { row: compact ? 52 : spec.row, gap: 8, top: spec.heading ? 56 : 18, foot: 18, heading: spec.heading ? { dy: 38, size: 24 } : null },
    { row: compact ? 50 : Math.max(36, spec.row - 4), gap: 4, top: spec.heading ? 40 : 14, foot: spec.heading ? 8 : 14, heading: spec.heading ? { dy: 27, size: 22 } : null },
    { row: compact ? 50 : 36, gap: 4, top: spec.heading ? 36 : 10, foot: 2, heading: spec.heading ? { dy: 23, size: 18 } : null },
  ];
  const fits = (t: (typeof tiers)[number]) => Math.floor((room - t.top - t.foot + t.gap) / (t.row + t.gap));
  // A list short enough to show whole: the roomiest spacing that shows it all, in two columns if it may and one won't do. One that scrolls anyway: the roomiest that shows a few rows, keeping its heading.
  const few = Math.min(want, spec.heading ? 5 : 4);
  const whole = want === spec.items;
  let columns = 1;
  let tier = whole ? tiers.find((t) => fits(t) >= want) : undefined;
  if (!tier && whole && spec.columns) {
    tier = tiers.find((t) => fits(t) >= Math.ceil(want / spec.columns!));
    if (tier) columns = spec.columns;
  }
  tier ??= tiers.find((t) => fits(t) >= few) ?? tiers[tiers.length - 1];
  const rows = columns > 1 ? want : Math.max(1, Math.min(want, fits(tier)));
  const h = tier.top + Math.ceil(rows / columns) * (tier.row + tier.gap) - tier.gap + tier.foot;
  const x = space.x + (space.w - width) / 2;
  const y = space.y + Math.max(margin, Math.min(space.h - h - margin, (space.h - h) / 2 - spec.raise));
  return {
    panel: { x, y, w: width, h },
    heading: tier.heading ? { y: y + tier.heading.dy, size: tier.heading.size } : null,
    list: { x: x + pad, y: y + tier.top, width: listWidth - (rows < spec.items ? 44 : 0), row: tier.row, gap: tier.gap, compact: compact || (spec.values && listWidth - (rows < spec.items ? 44 : 0) < 380), columns, ...(rows < spec.items ? { scrollControls: true } : {}) },
    rows,
  };
}

/** A pane of text or readings: the TV's size if it fits, else as much of the safe area as it can have; on a screen taller than it is wide, as tall as it likes. */
export function fitPane(frame: Frame, width: number, height: number, raise: number): Rect {
  const a = menuSpace(frame);
  if (a.h > a.w) height = Math.max(height, a.h);
  const margin = Math.min(12, a.w * 0.03);
  const w = Math.min(width, a.w - 2 * margin);
  const h = Math.min(height, a.h - 2 * margin);
  return { x: a.x + (a.w - w) / 2, y: a.y + Math.max(margin, (a.h - h) / 2 - raise), w, h };
}

/** The back button some panes have for a pointer: its middle and radius, inside the pane's top left. */
export function backButton(panel: Rect, headingY: number) {
  return { x: panel.x + 34, y: headingY - 9, r: 17 };
}

/** Moves a menu's pane and everything in it down by `dy`. */
function shiftMenu(m: MenuPanel, dy: number): MenuPanel {
  return { ...m, panel: { ...m.panel, y: m.panel.y + dy }, heading: m.heading && { ...m.heading, y: m.heading.y + dy }, list: { ...m.list, y: m.list.y + dy } };
}

/** The design-unit point a shot should put the fly at, as a Shot's `across` and `low`. */
function spot(frame: Frame, x: number, y: number) {
  const { width, height } = frame.design;
  return { across: x / (width / 2) - 1, low: y / (height / 2) - 1 };
}

/** What the menus' hints take along the foot of the safe area (drawMenuHints). */
const HINTS_ROOM = 38;

/** Keep the menus clear of button hints; a keyboard already takes that edge. */
export function menuSpace(frame: Frame): Rect {
  const a = safeRect(frame);
  if (frame.safe.bottom < 80) a.h = Math.max(1, a.h - HINTS_ROOM);
  return a;
}

/** The wordmark's size for a width: a 6.5th of it, in proportion to the brain's state under it. */
const wordmarkFor = (width: number, most: number) => Math.max(24, Math.min(most, (width - 32) / 6.5));

export type RoomLayout = {
  menu: MenuPanel;
  /** The card with the room's QR code and, under it, its code. */
  card: Rect;
  qr: Rect;
  code: { x: number; y: number; size: number };
};

/** Round the QR code inside its card, and the room under it for the code. */
const CARD_PAD = 14;
const CODE_ROOM = 40;
/** The QR code's side: as big as the TV has room for, for a phone across the room; never so small a phone has to come close. */
const QR_MOST = 210;
const QR_LEAST = 120;

/**
 * At a room: the menu (`spec`), and the card a phone scans to join it, its
 * code readable under it. Side by side where the screen is wide, the card on
 * the left; on a tall one the card over the menu. Either way clear of the
 * hints along the foot.
 */
export function roomLayout(frame: Frame, spec: MenuPanelSpec): RoomLayout {
  const a = safeRect(frame);
  const margin = 12;
  const gap = 16;
  const sized = (qr: number) => ({ w: qr + 2 * CARD_PAD, h: qr + 2 * CARD_PAD + CODE_ROOM });
  const place = (x: number, y: number, qr: number) => {
    const { w, h } = sized(qr);
    return { card: { x, y, w, h }, qr: { x: x + CARD_PAD, y: y + CARD_PAD, w: qr, h: qr }, code: { x: x + w / 2, y: y + CARD_PAD + qr + CODE_ROOM * 0.66, size: Math.min(26, qr / 7) } };
  };
  if (a.w >= a.h) {
    const qr = Math.max(QR_LEAST, Math.min(QR_MOST, a.h - 2 * HINTS_ROOM - 2 * CARD_PAD - CODE_ROOM, a.w * 0.36));
    const { w, h } = sized(qr);
    const menuWidth = Math.min(spec.width, a.w - 2 * margin - gap - w);
    const left = a.x + (a.w - w - gap - menuWidth) / 2;
    const menu = fitMenu({ x: left + w + gap - margin, y: a.y, w: menuWidth + 2 * margin, h: a.h }, { ...spec, width: menuWidth });
    return { menu, ...place(left, a.y + Math.max(margin, (a.h - h) / 2 - spec.raise), qr) };
  }
  const qr = Math.max(QR_LEAST, Math.min(QR_MOST, a.w - 2 * margin - 2 * CARD_PAD, a.h * 0.4));
  const { w, h } = sized(qr);
  const fitted = fitMenu({ x: a.x, y: a.y + h + gap, w: a.w, h: a.h - h - gap - HINTS_ROOM }, { ...spec, raise: 0 });
  // The two together in the middle of the height.
  const top = a.y + Math.max(margin, (a.h - HINTS_ROOM - (h + gap + fitted.panel.h)) / 2);
  const menu = shiftMenu(fitted, top + h + gap - fitted.panel.y);
  return { menu, ...place(a.x + (a.w - w) / 2, top, qr) };
}

export type LoadingLayout = {
  wordmark: { x: number; y: number; size: number };
  /** The brain waking; or, if it can't, why, with "Try again" in it. */
  panel: Rect;
  failure: Rect;
  retry: Rect;
  fly: { across: number; low: number };
};

/** The loading screen: the name at the top, the brain waking in a pane at the bottom (or why it couldn't, and a button to try again), the fly (behind it, already there) out of their way. */
export function loadingLayout(frame: Frame): LoadingLayout {
  const a = safeRect(frame);
  const under = Math.min(56, a.h * 0.117);
  const pane = (width: number, h: number) => {
    const w = Math.min(width, a.w - 24);
    return { x: a.x + (a.w - w) / 2, y: a.y + a.h - h - under, w, h };
  };
  const panel = pane(440, 132);
  const failure = pane(520, 150);
  const rw = Math.min(180, failure.w - 40);
  const retry = { x: failure.x + (failure.w - rw) / 2, y: failure.y + failure.h - 46, w: rw, h: 34 };
  // The name over the taller of the two panes, its letters (from 0.8 of its size above the baseline to a quarter below) clear of it.
  const room = failure.y - a.y - 16;
  const size = Math.min(wordmarkFor(a.w, 64), room / 1.05);
  const wordmark = { x: a.x + a.w / 2, y: Math.min(a.y + Math.max(size * 0.9 + 12, a.h * (150 / 480)), failure.y - 8 - size * 0.25), size };
  // As on the title: on a wide screen to the left; on a tall one between the name and the pane.
  const fly = a.w >= a.h * 1.2 ? { across: -0.56, low: 0.1 } : spot(frame, wordmark.x, (wordmark.y + panel.y) / 2);
  return { wordmark, panel, failure, retry, fly };
}

/** The room the HUD leaves the fly while playing, between the badge and what's in hand: its share of the height, and where the fly's middle falls in it (a share of the half-height below the middle), about two thirds of the way down. */
function playSpot(frame: Frame, hud: HudLayout) {
  const top = hud.topClear;
  const bottom = hud.handZone.y - 8;
  const half = frame.design.height / 2;
  return { share: (bottom - top) / frame.design.height, low: (top + 0.7 * (bottom - top) - half) / half };
}

/**
 * Where the fly goes while playing, against where the shots put it for the
 * TV's HUD: how much lower (a share of the half-height; negative is higher),
 * and how much wider the field of view (1 on the TV). On a short screen the
 * shelf and the label take more of the height, so the fly rises to stay clear
 * of them and is drawn a little smaller to fit the room left.
 */
export function playRoom(frame: Frame): { lower: number; wider: number } {
  const here = playSpot(frame, hudLayout(frame));
  const tv = playSpot(TV_FRAME, hudLayout(TV_FRAME));
  return { lower: here.low - tv.low, wider: Math.max(1, Math.sqrt(tv.share / here.share)) };
}
