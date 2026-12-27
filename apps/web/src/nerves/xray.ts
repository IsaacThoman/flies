// In play the glass follows the lens exactly, even when the player stops or
// reverses a peel. The pixel threshold is a lower limit: on a small enough
// picture the nervous system would be a smudge.

import type * as THREE from "three";
import type { ShowWhen } from "../settings.ts";

/** The fly's length on screen, in the world's pixels, from which the X-ray starts to show and by which it is all there. */
export const XRAY_PIXELS = { from: 60, full: 110 } as const;
export const XRAY_DISTANCE = { from: 8.5, full: 5.5 } as const;
/** Seconds the screensaver's X-ray takes to come and go. */
const EASE = 0.35;

/** Whether it is asked for now: by the setting, or by the View tool while playing. */
export function xrayWanted(setting: ShowWhen, screen: string, wallpaper: boolean, insideView: boolean): boolean {
  if (screen === "loading") return false;
  if (insideView && screen === "play" && !wallpaper) return true;
  return setting === "always" || (setting === "wallpaper" && wallpaper);
}

/** How much of it to show for a fly `pixels` long on screen. */
export function xrayForSize(pixels: number): number {
  const t = Math.min(1, Math.max(0, (pixels - XRAY_PIXELS.from) / (XRAY_PIXELS.full - XRAY_PIXELS.from)));
  return t * t * (3 - 2 * t);
}

export function xrayForDistance(distance: number, pixels: number): number {
  if (distance >= XRAY_DISTANCE.from || pixels <= XRAY_PIXELS.from) return 0;
  const t = Math.min(1, (XRAY_DISTANCE.from - distance) / (XRAY_DISTANCE.from - XRAY_DISTANCE.full));
  return t * t * (3 - 2 * t) * xrayForSize(pixels);
}

/** How many of the world's pixels a thing `length` long at `at` spans on screen, seen by `camera` in a world `rows` pixels high. */
export function pixelsLong(camera: THREE.PerspectiveCamera, at: THREE.Vector3, length: number, rows: number): number {
  // The depth of the plane, even when the fly is off axis or the picture
  // is shifted for a tablet. Objects behind the camera cannot show detail.
  const m = camera.matrixWorldInverse.elements;
  const z = -(m[2] * at.x + m[6] * at.y + m[10] * at.z + m[14]);
  return z > camera.near ? length * rows * camera.projectionMatrix.elements[5] / (2 * z) : 0;
}

export class Xray {
  /** 0 to 1, as the fly is drawn now. */
  amount = 0;

  update(dt: number, wanted: boolean, pixels: number, distance?: number) {
    if (distance !== undefined) {
      this.amount = xrayForDistance(distance, pixels);
      return;
    }
    const target = wanted ? xrayForSize(pixels) : 0;
    const k = 1 - Math.exp(-dt / EASE);
    this.amount += (target - this.amount) * k;
    // Exactly the ordinary fly once it has all but gone, so it costs nothing.
    if (target === 0 && this.amount < 0.01) this.amount = 0;
  }
}
