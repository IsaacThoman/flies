// Where things go on a screen of any shape. Each layout is worked out from
// the frame alone (its size in design units and its safe area), so it can be
// checked in Node at every shape; at the Apple TV's 854×480 each comes out
// where it always was. Rects are in design units.

import type { Frame } from "../display.ts";

export type Rect = { x: number; y: number; w: number; h: number };

/** Phone layouts need the same thumb reach when rotated. */
export const phoneLayout = (frame: Frame) => frame.coarse && Math.min(frame.design.width, frame.design.height) < 400;

/** The part of the screen clear of notches, home indicators and rounded corners. */
export function safeRect(frame: Frame): Rect {
  const { width, height } = frame.design;
  const s = frame.safe;
  return { x: s.left, y: s.top, w: Math.max(1, width - s.left - s.right), h: Math.max(1, height - s.top - s.bottom) };
}

/** A landscape sheet leaves a continuous window big enough for the fly. */
export function sheetWidth(available: number, margin: number, preferred: number) {
  const flyRoom = Math.max(margin, Math.min(240, available * 0.26));
  return Math.max(1, Math.min(preferred, available - margin - flyRoom));
}

/** How far past a target's edge a finger still counts as on it. */
export const touchSlop = (frame: Frame) => (frame.coarse ? 8 : 0);

export type LoadingLayout = {
  /** Why the brain couldn't wake, with "Try again" in it. */
  failure: Rect;
  retry: Rect;
};

/** Leave the world visible around the shortest useful explanation. */
export function loadingLayout(frame: Frame): LoadingLayout {
  const a = safeRect(frame);
  const w = Math.max(1, Math.min(440, a.w - 24));
  const h = Math.min(a.h, 166);
  const failure = { x: a.x + (a.w - w) / 2, y: a.y + (a.h - h) / 2, w, h };
  const rw = Math.max(1, Math.min(166, w - 32));
  const retry = { x: failure.x + (w - rw) / 2, y: failure.y + h - 59, w: rw, h: 44 };
  return { failure, retry };
}
