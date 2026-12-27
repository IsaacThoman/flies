// Drag to orbit. Tap to use a tool in place or rest a finger first to
// carry it. A second finger always takes the camera.

import { sameTarget } from "@fly/ui";
import type { Hit } from "@fly/ui";
import type { Gesture } from "./input.ts";

export type ToolUse = "once" | "hold";

/** The game, as the controls see it. */
export interface PlayTarget {
  /** How the tool in hand is used. */
  tool(): ToolUse;
  /** What the HUD drew under a point (0 to 1 across and down the screen), if anything. */
  hudAt(x: number, y: number): Hit | null;
  /** Puts the hand under a point, and keeps it there (`follow`) as the camera moves; whether it is on the world rather than the air. */
  aim(x: number, y: number, follow: boolean): boolean;
  /** The pointer no longer says where the hand is: a finger lifted, the mouse left, a drag is turning the camera. */
  unaim(): void;
  /** Uses the tool in hand once, where the hand is. */
  use(): void;
  /** Tray keys commit only when released on the original key. The fader and trace track drags. */
  hud(type: "hover" | "leave" | "down" | "up" | "cancel", x: number, y: number, hit: Hit | null, tap: boolean): void;
  hudDrag?(x: number, y: number): void;
  /** Turns the camera round the fly (radians round, and up). */
  turn(yaw: number, pitch: number): void;
  /** Zooms in (under 1) or out around a point, 0 to 1 across and down the canvas. */
  zoom(factor: number, x: number, y: number): void;
  /** The hand is on the camera, or has let go of it. */
  holdCamera(held: boolean): void;
  /** Back to Follow's distance and height, on the same side of the fly. */
  home(): void;
}

/** A drag the screen's width turns the camera this far round the fly (radians), and one its height this far up. */
export const DRAG_ROUND = 3;
export const DRAG_UP = 1.6;
/** One click of a mouse wheel brings the camera this much nearer or farther (the camera eases it in). */
export const NOTCH_ZOOM = 1.2;
/** A trackpad's pinch: how much nearer or farther per CSS pixel it reports (as a power of e). */
const PINCH_ZOOM = 0.01;
// Browsers round the two contacts separately. A parallel drag can otherwise
// move the zoom target, and a symmetric spread can nudge the orbit.
const PINCH_EPSILON = 1e-6;
/** A trackpad's scroll: radians round, and up, per CSS pixel, in the same proportion as a drag's. */
const SCROLL_ROUND = 0.006;
const SCROLL_UP = (SCROLL_ROUND * DRAG_UP) / DRAG_ROUND;
type Grip =
  | { kind: "hud"; hit: Hit; valid: boolean }
  | { kind: "press"; x: number; y: number; touch: boolean }
  | { kind: "tool"; touch: boolean; use: ToolUse }
  | { kind: "turn"; x: number; y: number }
  | { kind: "spent" };

export class PlayControls {
  #grip: Grip | null = null;

  /** Feather or Air is pressed. The game checks whether the tip is on the world. */
  get holding() {
    return this.#grip?.kind === "tool" && this.#grip.use === "hold";
  }

  /** A finger has picked up the tool for precise aiming. */
  get touchAiming() {
    return this.#grip?.kind === "tool" && this.#grip.touch;
  }

  /** The camera is being turned by a drag. */
  get turning() {
    return this.#grip?.kind === "turn";
  }

  /** Something is pressed and not yet let go. */
  get pressed() {
    return this.#grip !== null;
  }

  /** Whatever is pressed now does nothing more until it lifts (the wallpaper took over, a menu opened). */
  spend() {
    if (this.#grip) this.#grip = { kind: "spent" };
  }

  /** Lets go of everything at once, without acting. */
  reset() {
    this.#grip = null;
  }

  gesture(g: Gesture, target: PlayTarget, mouse: boolean) {
    const grip = this.#grip;
    if (grip?.kind === "spent") {
      if (g.type === "up" || g.type === "cancel") this.#grip = null;
      return;
    }
    switch (g.type) {
      case "hover": {
        const hit = target.hudAt(g.x, g.y);
        target.hud("hover", g.x, g.y, hit, false);
        if (mouse) target.aim(g.x, g.y, !hit);
        return;
      }
      case "leave":
        target.hud("leave", 0, 0, null, false);
        target.unaim();
        return;
      case "down": {
        const hit = target.hudAt(g.x, g.y);
        if (hit) {
          this.#grip = { kind: "hud", hit: { ...hit }, valid: true };
          target.hud("down", g.x, g.y, hit, false);
          return;
        }
        // The right and middle buttons turn the camera wherever they are pressed.
        if (g.button !== 0) {
          this.#turn(g.x, g.y, target);
          return;
        }
        // A finger may be about to turn the camera. Keep the hand still
        // until the finger lifts or commits to aiming.
        if (!g.touch && !target.aim(g.x, g.y, true)) this.#turn(g.x, g.y, target);
        else if (!g.touch && target.tool() === "hold") this.#grip = { kind: "tool", touch: false, use: "hold" };
        else this.#grip = { kind: "press", x: g.x, y: g.y, touch: g.touch };
        return;
      }
      case "hold":
        if (grip?.kind === "press" && grip.touch) {
          this.#grip = { kind: "tool", touch: true, use: target.tool() };
          target.aim(g.x, g.y, true);
        }
        return;
      case "drag":
        if (!grip) return;
        if (grip.kind === "tool") target.aim(g.x, g.y, true);
        else if (grip.kind === "press") {
          if (!g.far) return;
          // Moved past a tap: it is turning the camera, from where it went down.
          this.#turn(grip.x, grip.y, target);
          this.gesture(g, target, mouse);
        } else if (grip.kind === "turn") {
          target.turn(-(g.x - grip.x) * DRAG_ROUND, (g.y - grip.y) * DRAG_UP);
          grip.x = g.x;
          grip.y = g.y;
        } else if (grip.kind === "hud") {
          if (g.far) grip.valid = false;
          target.hudDrag?.(g.x, g.y);
        }
        return;
      case "up":
        this.#grip = null;
        if (!grip) return;
        if (grip.kind === "hud") {
          const hit = target.hudAt(g.x, g.y);
          target.hud("up", g.x, g.y, hit, g.tap && grip.valid && sameTarget(grip.hit, hit));
        } else if (grip.kind === "press" || grip.kind === "tool") {
          // A missed final move must not turn a stray release into a drop.
          const drop = grip.kind === "tool" ? grip.use === "once" : g.tap && target.tool() === "once";
          if (!grip.touch && g.double) target.home();
          else if (drop && !target.hudAt(g.x, g.y) && target.aim(g.x, g.y, true)) target.use();
          if (grip.touch) target.unaim();
        } else if (grip.kind === "turn") {
          target.holdCamera(false);
          // A double click in the air also resets the camera.
          if (g.double) target.home();
          if (mouse) target.aim(g.x, g.y, !target.hudAt(g.x, g.y));
        }
        return;
      case "cancel":
        if (grip?.kind === "turn") target.holdCamera(false);
        if (grip?.kind === "hud") target.hud("cancel", 0, 0, null, false);
        this.#grip = null;
        target.unaim();
        return;
      case "pinch":
        // Two fingers: spread or pinched, nearer or farther; moved together, round.
        if (grip?.kind === "turn") target.holdCamera(false);
        if (grip?.kind === "hud") target.hud("cancel", 0, 0, null, false);
        this.#grip = null;
        target.unaim();
        if (Math.abs(g.scale - 1) > PINCH_EPSILON) target.zoom(1 / Math.max(0.2, g.scale), g.x, g.y);
        if (Math.abs(g.dx) > PINCH_EPSILON || Math.abs(g.dy) > PINCH_EPSILON) target.turn(-g.dx * DRAG_ROUND, g.dy * DRAG_UP);
        return;
      case "pinchEnd":
        return;
      case "wheel":
        this.#wheel(g, target);
        return;
    }
  }

  #turn(x: number, y: number, target: PlayTarget) {
    this.#grip = { kind: "turn", x, y };
    target.unaim();
    target.holdCamera(true);
  }

  #wheel(g: Extract<Gesture, { type: "wheel" }>, target: PlayTarget) {
    if (target.hudAt(g.x, g.y)) return;
    if (g.zoom) target.zoom(Math.exp(g.dy * PINCH_ZOOM), g.x, g.y);
    else if (g.notch) target.zoom(Math.pow(NOTCH_ZOOM, Math.sign(g.dy)), g.x, g.y);
    // The page's content follows the fingers, so the camera turns as a drag the same way would.
    else target.turn(g.dx * SCROLL_ROUND, -g.dy * SCROLL_UP);
  }
}
