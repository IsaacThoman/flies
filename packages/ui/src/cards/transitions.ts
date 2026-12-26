// A card's comings and goings, as springs on its transition channels (quad.ts
// QuadMotion): they cost the GPU's numbers only, never a drawing or an upload,
// and any of them can be interrupted by another, from wherever the card is.

import type { Quad } from "./quad.ts";
import { uiPreferences } from "../preferences.ts";

/** Comes in from `dx`, `dy` (design units) away, fading up. */
export function slideIn(q: Quad, dx: number, dy: number, response = 0.4) {
  const m = q.motion();
  m.dx.tune(response).snap(dx).to(0);
  m.dy.tune(response).snap(dy).to(0);
  m.opacity.tune(response * 0.6).snap(0).to(1);
  return q;
}

/** Goes `dx`, `dy` away from where it is, fading out. */
export function slideOut(q: Quad, dx: number, dy: number, response = 0.4) {
  const m = q.motion();
  m.dx.tune(response).to(uiPreferences.reduceMotion ? 0 : dx);
  m.dy.tune(response).to(uiPreferences.reduceMotion ? 0 : dy);
  m.opacity.tune(response * 0.6).to(0);
  return q;
}

/** Pops up from small, a little past full size and back. */
export function popIn(q: Quad, from = 0.6, response = 0.38, bounce = 0.55) {
  const m = q.motion();
  m.scale.tune(response, bounce).snap(from).to(1);
  m.opacity.tune(response * 0.5).snap(0).to(1);
  return q;
}

/** Shrinks away. */
export function popOut(q: Quad, to = 0.8, response = 0.25) {
  const m = q.motion();
  m.scale.tune(response).to(uiPreferences.reduceMotion ? 1 : to);
  m.opacity.tune(response * 0.8).to(0);
  return q;
}

/** Fades to `opacity` from wherever it is. */
export function fadeTo(q: Quad, opacity: number, response = 0.3) {
  q.motion().opacity.tune(response).to(opacity);
  return q;
}

/** A nudge of its scale, as a press: it springs back by itself. */
export function press(q: Quad, kick = -2.5) {
  const scale = q.motion().scale;
  scale.tune(0.18, 0.7).to(scale.target, uiPreferences.reduceMotion ? 0 : kick);
  return q;
}
